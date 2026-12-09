import { timedFetch } from "./timedFetch";
import { reportFieldIssue } from "./fieldIssues";
import CheckinStepBar from "./CheckinStepBar";
import LocationPermissionModal from "@/shared/LocationPermissionModal";
import { checkinSteps } from "./checkinSteps";
import { SwipeToConfirm } from "@/motion/ConfirmGestures";
import { CodeShakeBox } from "@/motion/CopyMorphButton";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import { parseClockInGeofencePrompt } from "@/components/staffing/geofenceHelpers";
import {
  TIMESHEET_CLOCKED_IN_HINT,
  TIMESHEET_DONE_BODY,
  TIMESHEET_DONE_TITLE,
  TIMESHEET_INTRO,
  workedHours,
} from "./timesheetOnly";
import {
  PHOTOS_ONLY_CLOCKED_IN_HINT,
  PHOTOS_ONLY_DONE_BODY,
  PHOTOS_ONLY_INTRO,
  PHOTOS_ONLY_SAVED_CLOCKED_IN_HINT,
  hasCheckinBrandBadge,
  sanitizePhotosOnlyContext,
} from "./photosOnlyCheckin";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useParams } from "react-router";
import { ChevronDown, MapPin } from "lucide-react";
import {
  FALLBACK_ACCENT,
  apiOrigin,
  checkinResources,
  fetchWithTimeout,
  flushQueuedRecap,
  fmtDay,
  fmtTime,
  postCheckinClock,
  postCheckinPayableMileage,
  postCheckinRoaming,
  readIdentity,
  telHref,
  todayISO,
  writeIdentity,
} from "./checkinHelpers";
import type {
  CheckinResource,
  Clock,
  Context,
} from "./checkinTypes";
import {
  card,
  errText,
  h2,
  helperText,
  inkAccentOnLight,
  inkOnAccent,
  input,
  label,
  primaryBtn,
  resourceCard,
  safeButtonAccent,
  secondaryBtn,
  wrap,
} from "./checkinStyles";
import {
  readOpenRecap,
  writeOpenRecap,
} from "./photoDraft";
import {
  clearDraft,
  draftHasAnswers,
  hasRecapDraft,
} from "./recapDraft";
import {
  buildShiftReceiptMetrics,
  clearShiftReceiptSnapshot,
  computeRecapSamplesCount,
  deriveCheckinSyncPill,
  readShiftReceiptSnapshot,
} from "./checkinReceiptAndSync";
import {
  CheckinDoneCheck,
  CheckinSyncPill,
  ShiftReceiptCard,
} from "./CheckinReceiptCard";
import {
  CLOCK_FETCH_TIMEOUT_MS,
  clearCachedContext,
  clearPendingClock,
  clearPendingClockOut,
  enqueueClockIn,
  enqueueClockOut,
  flushPendingClock,
  flushPendingClockOut,
  isOfflineClockFailure,
  offlineClockBanner,
  offlineClockOutBanner,
  readCachedContext,
  readPendingClock,
  readPendingClockOut,
  readLostPunch,
  clearLostPunch,
  formatSavedClockTime,
  type LostPunch,
  writeCachedContext,
  type PendingClockIn,
  type PendingClockOut,
} from "./offlineClock";
import {
  clearPartialPhotoWarning,
  clearPendingRecap,
  clearRecapRejection,
  offlineRecapBanner,
  partialPhotoWarningBanner,
  readPartialPhotoWarning,
  readPendingRecap,
  queueRetryDelayMs,
  rejectedRecapBanner,
  type PartialPhotoWarning,
  type PendingRecap,
} from "./offlineRecap";
import {
  hasUnsentWork,
  readUnsentWork,
  unsentWorkMessage,
} from "./unsentWork";
import {
  clearPendingMileage,
  enqueueMileage,
  flushPendingMileage,
  offlineMileageBanner,
  provisionalClaimFromPending,
  readPendingMileage,
  type PendingMileage,
} from "./offlineMileage";
import {
  clearPendingRoaming,
  deriveEffectiveRoamingState,
  enqueueRoamingAction,
  flushPendingRoaming,
  offlineRoamingBanner,
  readPendingRoaming,
  type PendingRoamingAction,
} from "./offlineRoaming";
import {
  CHECKIN_SYNC_MESSAGE,
  requestCheckinBackgroundSync,
} from "@/public/registerCheckinPwa";
import {
  CHECK_IN_ANOTHER_GIG_HINT,
  CHECK_IN_SOMEWHERE_ELSE,
  CLEAR_LEFTOVER_ERROR,
  clearChosenShiftDate,
  eventCalendarDate,
  finishPriorRecapLabel,
  FORGOT_PAST_RECAP_CTA,
  FORGOT_PAST_RECAP_HINT,
  isLeftoverCheckinSession,
  isPastDayWalkupSession,
  LEFTOVER_PRIMARY_BUSY,
  newDayPrimaryLabel,
  offerFinishPriorRecap,
  PAST_DAY_NO_CLOCK,
  readChosenShiftDate,
  showNewDayGate,
  START_OVER_LINK,
  writePastRecapIntent,
} from "./leftoverCheckin";
import {
  canAttemptOpenPunchResume,
  lookupShiftsByPhone,
  resumeOpenShift,
  shouldDropSessionToken,
  shouldKeepCachedSession,
} from "./checkinSession";
import { ActionMorphButton } from "@/motion/ActionMorphButton";
import { holdActionSuccess, type ActionPhase } from "@/motion/opsMotion";
import { TenantLogo } from "@/layout/TenantLogo.tsx";
import { shouldShowSamplingStopCard } from "./samplingStops";
import {
  storePrepKitHasContent,
  storePrepKitShouldStartOpen,
} from "./storePrepKit";
import { RecapPreviewButton, RecapPreviewSheet } from "./RecapPreview";
import { previewFromContext } from "./recapPreviewModel";
import IdentifyStep from "./IdentifyStep";
import FieldLangToggle from "./FieldLangToggle";
import CheckinInstallBanner from "./CheckinInstallBanner";
import OfflineQueueDrawer, {
  type OfflineQueueInspectorItem,
} from "./OfflineQueueDrawer";

const TimesheetIdentify = lazy(() => import("./TimesheetIdentify"));
const StorePrepKitCard = lazy(() =>
  import("./StorePrepKitCard").then((m) => ({ default: m.StorePrepKitCard })),
);
const BrandReadinessCard = lazy(() =>
  import("./BrandReadinessCard").then((m) => ({ default: m.BrandReadinessCard })),
);
const ProductQuestionsBox = lazy(() => import("./ProductQuestionsBox"));
const MyShiftsCard = lazy(() => import("./MyShiftsCard"));
const loadPayableMileageStep = () => import("./PayableMileageStep");
const loadLiveShiftCounterCard = () => import("./LiveShiftCounterCard");
const loadShiftStatusActionCard = () => import("./ShiftStatusActionCard");
const PayableMileageStep = lazy(loadPayableMileageStep);
const LiveShiftCounterCard = lazy(loadLiveShiftCounterCard);
const ProgramSwitch = lazy(() => import("./ProgramSwitch"));
const StoreFix = lazy(() => import("./StoreFix"));
const ShiftStatusActionCard = lazy(loadShiftStatusActionCard);

const loadRecapFormChunk = () => import("./RecapForm");
const LazyRecapForm = lazy(loadRecapFormChunk);
import {
  clearLiveShiftCounter,
  hasSavedLiveCounterActivity,
  syncLiveCounterToRecapDraft,
} from "./liveShiftCounter";
import { showProgramSwitch } from "./programSwitchRules";
import { showStoreFix } from "./storeFixRules";
import {
  payableMileageComplete,
  shouldCollectPayableMileage,
  type PayableMileageClaim,
  type PayableMileageState,
} from "./payableMileage";
import {
  SECOND_SHIFT_HINT,
  SECOND_SHIFT_LABEL,
  SECOND_SHIFT_PROMPT,
  supportsStandingSecondShift,
} from "./secondShift";
import {
  recapOnlyIntro,
} from "./programPickerGate";

/**
 * Public, no-login web check-in for a BA working a specific event.
 *
 * The URL carries the event's walk-up code (`/checkin/:code`). A BA opens it,
 * types who they are, clocks in, works, clocks out, and files the event's FULL
 * custom recap template — photos and all — right in the browser. No app, no
 * account. It's the web twin of the mobile walk-up flow; the backend
 * (`/api/public/checkin/*`) mints a signed session token on identify that
 * authorizes the follow-up clock / photo-upload / recap calls.
 *
 * Plain fetch (no Relay / JWT) so it works fully logged-out. The session token
 * is kept in localStorage keyed by the code, so a returning link resumes where
 * the BA left off (clocked in → clock out → recap → done).
 */

/**
 * Full-screen QR viewer.
 *
 * Sized and coloured for ONE job: a consumer scanning it off the BA's phone from
 * a foot or two away. That drives three things worth not "tidying" later —
 *
 *  - the code sits on PURE WHITE with its own padding. No scrim, no accent wash
 *    and no opacity over the image: tinting a QR is how you make it unreadable
 *    to a camera that's already fighting store glare.
 *  - it takes essentially the full viewport width. The source PNG is 1230px, so
 *    even at full width on a 3x phone it's being downscaled, never blown up.
 *  - the sheet scrolls, so the code never gets shrunk to fit next to the caption
 *    on a short screen.
 */
function QrViewer({
  resource,
  onClose,
}: {
  resource: CheckinResource;
  onClose: () => void;
}) {
  useEscapeClose(true, onClose, { priority: LAYER_PRIORITY.SHEET });

  // Don't let the page behind scroll under the viewer.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={resource.label}
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        background: "rgba(8,10,14,0.88)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "flex-start",
        padding: "18px 12px 28px",
        overflowY: "auto",
        WebkitOverflowScrolling: "touch",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          width: "100%",
          maxWidth: 560,
          gap: 12,
          marginBottom: 12,
          flex: "0 0 auto",
        }}
      >
        <span style={{ color: "#fff", fontSize: 15, fontWeight: 600 }}>
          {resource.label}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          style={{
            border: "1px solid rgba(255,255,255,0.35)",
            background: "rgba(255,255,255,0.08)",
            color: "#fff",
            borderRadius: 999,
            width: 44,
            height: 44,
            minWidth: 44,
            minHeight: 44,
            fontSize: 20,
            lineHeight: 1,
            cursor: "pointer",
            flex: "0 0 auto",
          }}
        >
          &times;
        </button>
      </div>

      {/* Stop clicks on the code itself from dismissing it — a consumer leaning
          in to scan will touch the screen, and losing the code mid-scan is the
          one failure this flow can't afford. */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "#fff",
          borderRadius: 16,
          padding: 14,
          width: "100%",
          maxWidth: 520,
          flex: "0 0 auto",
          boxShadow: "0 18px 50px rgba(0,0,0,0.45)",
        }}
      >
        <img
          src={resource.url}
          alt={resource.label}
          style={{ display: "block", width: "100%", height: "auto" }}
        />
      </div>

      <p
        style={{
          color: "rgba(255,255,255,0.86)",
          fontSize: 13.5,
          lineHeight: 1.45,
          textAlign: "center",
          maxWidth: 420,
          margin: "14px 0 0",
          flex: "0 0 auto",
        }}
      >
        {resource.note || "Have them scan this with their phone camera."}
        <br />
        <span style={{ opacity: 0.65 }}>
          Turn your screen brightness up if it won&apos;t scan.
        </span>
      </p>
    </div>
  );
}

/**
 * The brand's BA references as buttons, under the header on every screen.
 *
 * Renders nothing when the brand has none configured, which is most of them — an
 * empty bordered box would be worse than the absence.
 */
function ResourceButtons({
  resources,
  accent,
}: {
  resources: CheckinResource[];
  accent: string;
}) {
  const [viewing, setViewing] = useState<CheckinResource | null>(null);
  if (!resources.length) return null;

  return (
    <>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          margin: "0 0 14px",
        }}
      >
        {resources.map((r, i) => {
          const body = (
            <>
              <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{r.label}</span>
                {r.note ? (
                  <span style={{ color: "#44403c", fontSize: 12.5, opacity: 1 }}>{r.note}</span>
                ) : null}
              </span>
              <span style={{ fontSize: 18, opacity: 0.6 }} aria-hidden="true">
                {r.kind === "image" ? "⤢" : "↗"}
              </span>
            </>
          );

          // An image opens the viewer in place; anything else stays a real
          // anchor, so long-press, "open in new tab" and copy-link all keep
          // working for a BA who wants the deck on another device.
          return r.kind === "image" ? (
            <button
              key={`${r.url}-${i}`}
              type="button"
              onClick={() => setViewing(r)}
              style={resourceCard(accent)}
            >
              {body}
            </button>
          ) : (
            <a
              key={`${r.url}-${i}`}
              href={r.url}
              target="_blank"
              rel="noopener noreferrer"
              style={resourceCard(accent)}
            >
              {body}
            </a>
          );
        })}
      </div>
      {viewing ? (
        <QrViewer resource={viewing} onClose={() => setViewing(null)} />
      ) : null}
    </>
  );
}

export default function SparkCheckin() {
  const { code = "" } = useParams<{ code: string }>();
  const storeKey = `spark.checkin.${code}`;

  const [ctx, setCtx] = useState<Context | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(storeKey);
    } catch {
      return null;
    }
  });
  // One silent resume per page life; Start over suppresses it so the BA who
  // just asked for a fresh form isn't bounced straight back.
  const resumeAttempted = useRef(false);

  // ── Load / refresh context (with the session token if we have one) ─────────
  const refresh = useCallback(async () => {
    if (!code) return;
    try {
      // Session token rides a header, never the URL — keeps the bearer out of
      // access logs / browser history / Referer.
      const res = await timedFetch(`${apiOrigin()}/api/public/checkin/${encodeURIComponent(code)}`, {
        headers: token ? { "X-Checkin-Session": token } : undefined,
      });
      const json = (await res.json()) as Context;
      if (!res.ok || json.error) {
        setLoadErr(json.message || "This check-in link isn't active.");
        setCtx(null);
      } else {
        // Session (clocked-in) payloads historically omitted locationMode.
        // Keep the standing-link market mode so Feel Free still shows
        // Log this stop after identify.
        const prior = readCachedContext<Context>(code);
        const keepCache = shouldKeepCachedSession({
          incomingHasSession: Boolean(json.session),
          cachedHasSession: Boolean(prior?.session),
          cachedEventDate: prior?.event?.date,
          today: todayISO(),
          isLeftover: isLeftoverCheckinSession,
        });
        if (keepCache && prior?.session) {
          // Bare tenant landing after a soft miss — keep showing today's
          // clocked-in shell instead of flashing identify / wiping cache.
          const merged = sanitizePhotosOnlyContext({
            ...prior,
            photosOnly: json.photosOnly ?? prior.photosOnly,
            locationMode: json.locationMode ?? prior.locationMode,
            markets: json.markets?.length ? json.markets : prior.markets,
            brand: json.brand ?? prior.brand,
            resources: json.photosOnly
              ? []
              : json.resources?.length
                ? json.resources
                : prior.resources,
          });
          writeCachedContext(code, merged);
          setCtx(merged);
        } else {
          setCtx((prev) => {
            const next = sanitizePhotosOnlyContext({
              ...json,
              locationMode: json.locationMode ?? prev?.locationMode,
              markets: json.markets?.length ? json.markets : prev?.markets,
            });
            writeCachedContext(code, next);
            return next;
          });
        }
        setLoadErr(null);
        // Only drop a bearer the API named dead. Wiping on every bare tenant
        // payload is what made a BA look "not clocked in" after leaving for
        // the photo-release QR while Attendance still had their punch.
        if (
          shouldDropSessionToken({
            mode: json.mode,
            hasToken: Boolean(token),
            hasSession: Boolean(json.session),
            sessionError: json.sessionError,
          })
        ) {
          try {
            window.localStorage.removeItem(storeKey);
          } catch {
            /* private mode */
          }
          setToken(null);
        }
      }
    } catch {
      const cached = readCachedContext<Context>(code);
      if (cached) {
        // Last good shell — a BA who already opened this link can still
        // clock in / draft a recap when the reload itself has no bars.
        setCtx(cached);
        setLoadErr(null);
      } else {
        setLoadErr("Couldn't load this check-in. Check your connection and reload.");
      }
    }
  }, [code, token, storeKey]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Pre-warm split field chunks during idle *after* the check-in shell loads
  // its context so Step 1 (Identify / Clock In) gets 100% of 1-bar store LTE
  // bandwidth first, while RecapForm and shift action cards are cached before
  // entering an offline dead zone.
  useEffect(() => {
    if (!ctx) return;
    const warm = () => {
      void loadRecapFormChunk().catch(() => {});
      void loadPayableMileageStep().catch(() => {});
      void loadLiveShiftCounterCard().catch(() => {});
      void loadShiftStatusActionCard().catch(() => {});
    };
    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      const id = window.requestIdleCallback(warm, { timeout: 2500 });
      return () => window.cancelIdleCallback?.(id);
    }
    const timer = globalThis.setTimeout(warm, 900);
    return () => globalThis.clearTimeout(timer);
  }, [ctx]);

  // No live session but this phone remembers who they are: ask the server
  // whether that number is on the clock today and, if so, put them straight
  // back on the shift (any standing code — FF / LD / TH / BD / …). The API's
  // resumeOnly never starts a new check-in, so a miss just leaves identify.
  useEffect(() => {
    if (!ctx) return;
    if (resumeAttempted.current) return;

    const who = readIdentity(code);
    if (
      !canAttemptOpenPunchResume({
        mode: ctx.mode,
        recapOnly: ctx.recapOnly,
        hasLiveSession: Boolean(token && ctx.session),
        phone: who.phone,
      })
    ) {
      return;
    }

    resumeAttempted.current = true;
    let cancelled = false;
    void (async () => {
      const today = todayISO();
      const { openShift } = await lookupShiftsByPhone({
        origin: apiOrigin(),
        code,
        phone: who.phone,
        firstName: who.firstName,
        lastName: who.lastName,
        eventDate: today,
      });
      if (cancelled || !openShift) return;
      const json = await resumeOpenShift({
        origin: apiOrigin(),
        code,
        phone: who.phone,
        firstName: who.firstName,
        lastName: who.lastName,
        email: who.email,
        eventDate: openShift.eventDate || today,
      });
      if (cancelled || !json) return;
      const chosen = readChosenShiftDate(code);
      if (
        chosen &&
        chosen.chosenOn === today &&
        eventCalendarDate(chosen.date) !== today
      ) {
        return;
      }
      try {
        window.localStorage.setItem(storeKey, json.sessionToken);
      } catch {
        /* private mode */
      }
      writeIdentity(code, {
        ...who,
        ...(openShift.address.trim() ? { lastPlace: openShift.address.trim() } : {}),
      });
      setToken(json.sessionToken);
    })();
    return () => {
      cancelled = true;
    };
  }, [ctx, token, code, storeKey]);

  // Flush clock-in + recap queues even if the BA is still on identify
  // (they started over) or the recap form is closed. Idempotent.
  useEffect(() => {
    if (!code) return;
    const flush = () => {
      void flushPendingClock({
        code,
        postClock: (body) => postCheckinClock(code, body),
      })
        .then(() =>
          flushPendingClockOut({
            code,
            postClock: (body) => postCheckinClock(code, body),
          }),
        )
        .then(() =>
          flushPendingMileage({
            code,
            postMileage: (body) => postCheckinPayableMileage(code, body),
          }),
        )
        .then((mileageRes) =>
          flushPendingRoaming({
            code,
            postAction: (path, body) => postCheckinRoaming(code, path, body),
          }).then((roamingRes) => {
            if (
              mileageRes === "flushed" ||
              mileageRes === "already" ||
              roamingRes === "flushed" ||
              roamingRes === "partial"
            ) {
              void refresh();
            }
            return flushQueuedRecap(code);
          }),
        )
        .then((result) => {
          if (result === "flushed" || result === "already") void refresh();
        });
    };
    const onOnline = () => flush();
    const onVis = () => {
      if (document.visibilityState === "visible") flush();
    };
    const onSwMessage = (ev: MessageEvent) => {
      if (ev.data && typeof ev.data === "object" && ev.data.type === CHECKIN_SYNC_MESSAGE) {
        flush();
      }
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVis);
    navigator.serviceWorker?.addEventListener?.("message", onSwMessage);
    flush();
    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVis);
      navigator.serviceWorker?.removeEventListener?.("message", onSwMessage);
    };
  }, [code, refresh]);

  // Same crew works these stores week after week, so the link has to be
  // reusable. Dropping the session token returns them to the store + date
  // step for a fresh event; their NAME is kept (see IDENTITY_KEY) so a repeat
  // BA only answers "which store, what day".
  //
  // Returns false, and changes nothing, while a clock-in, clock-out, mileage
  // claim or recap is still waiting to send. This used to clear those queues,
  // so work saved with no bars was deleted by the next "Check in somewhere
  // else". The queues are one slot per link, so they cannot follow the BA
  // into the next check-in; the switch waits for them instead.
  const startAnother = useCallback((): boolean => {
    const unsent = readUnsentWork(code);
    if (hasUnsentWork(unsent)) return false;
    resumeAttempted.current = true;
    try {
      window.localStorage.removeItem(storeKey);
      clearChosenShiftDate(code);
      clearPendingClock(code);
      clearPendingMileage(code);
      clearPendingRoaming(code);
      clearCachedContext(code);
      // A recap the server refused is not retrying, so it does not hold the
      // BA here, but it is the only copy of those answers: leave it (and its
      // draft) on the phone for Try again / Ignite.
      if (!unsent.rejectedRecap) {
        clearPendingRecap(code);
        if (token) {
          clearDraft(code, token);
          clearLiveShiftCounter(code, token);
          clearShiftReceiptSnapshot(code, token);
        }
      }
    } catch {
      /* private mode — clearing state below is enough for this session */
    }
    setToken(null);
    setCtx(null);
    setLoadErr(null);
    return true;
  }, [storeKey, code, token]);

  const accent = ctx?.brand.primaryColor || FALLBACK_ACCENT;
  const clockState = ctx?.session?.clock.state ?? "not_started";
  const identified = Boolean(token && ctx?.session);
  // Filed content only — the API's has_recap() ignores empty clock-out stubs.
  const hasRecap = Boolean(ctx?.session?.hasRecap);
  const priorDaySession =
    identified &&
    ctx?.mode === "tenant" &&
    showNewDayGate({
      eventDate: ctx?.event?.date,
      today: todayISO(),
      chosen: readChosenShiftDate(code),
    });
  // True only while they chose to file the prior day's recap. Until then the
  // new-day gate is the page, so yesterday's event title stays off screen.
  const [priorRecapOpen, setPriorRecapOpen] = useState(false);
  // "Wrong program? Change it": the recap form is closed while the switch
  // runs, then remounted on the new program's form (epoch bump).
  const [programSwitching, setProgramSwitching] = useState(false);
  const [programEpoch, setProgramEpoch] = useState(0);
  // Read-only recap preview sheet. `false` = closed; otherwise the program to
  // show (null = the link's default / ask). Opening it never identifies,
  // clocks in, or creates anything.
  const [previewOpen, setPreviewOpen] = useState<false | { programId: string | null }>(false);
  const closePreview = useCallback(() => setPreviewOpen(false), []);
  // Collapsible "Shift prep & resources" drawer below the active shift action.
  const [prepOpen, setPrepOpen] = useState(false);
  const [prepViewed, setPrepViewed] = useState(false);
  useEffect(() => {
    setPrepOpen(false);
    setPrepViewed(false);
  }, [code]);
  useEffect(() => {
    if (!priorDaySession) setPriorRecapOpen(false);
  }, [priorDaySession]);

  if (loadErr) {
    return (
      <Shell framed brand={ctx?.brand}>
        <p
          className="text-xs uppercase tracking-[0.22em] text-stone-500 mb-2"
        >
          Walk-up check-in
        </p>
        <h1
          className="text-2xl font-bold mb-3"
          style={{ fontFamily: "Georgia, serif" }}
        >
          This check-in link isn't active.
        </h1>
        <p className="text-sm text-stone-600 mb-4">{loadErr}</p>
        <p className="text-sm text-stone-600">
          If you were sent here for a shift, ask your Ignite contact for a
          new link. This page is for brand ambassadors — it will not sign
          you into Spark.
        </p>
      </Shell>
    );
  }
  if (!ctx) {
    return (
      <Shell framed>
        <div
          aria-busy="true"
          aria-label="Loading check-in"
          data-testid="checkin-loading-skeleton"
          style={{ display: "flex", flexDirection: "column", gap: 16 }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="skeleton-block" style={{ height: 26, width: "62%", borderRadius: 8 }} />
            <div className="skeleton-block" style={{ height: 14, width: "84%", borderRadius: 6 }} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="skeleton-block"
                style={{ height: 28, borderRadius: 999 }}
              />
            ))}
          </div>
          <div
            style={{
              borderRadius: 16,
              border: "1px solid rgba(28, 25, 23, 0.08)",
              padding: 16,
              display: "flex",
              flexDirection: "column",
              gap: 12,
              background: "#fafaf8",
            }}
          >
            <div className="skeleton-block" style={{ height: 12, width: "34%", borderRadius: 6 }} />
            <div className="skeleton-block" style={{ height: 44, width: "100%", borderRadius: 10 }} />
            <div className="skeleton-block" style={{ height: 44, width: "100%", borderRadius: 10 }} />
            <div className="skeleton-block" style={{ height: 52, width: "100%", borderRadius: 12, marginTop: 4 }} />
          </div>
        </div>
      </Shell>
    );
  }

  const hidePriorEvent = Boolean(priorDaySession && !priorRecapOpen);
  const resources = ctx.photosOnly ? [] : checkinResources(ctx);
  const hasPrepKit =
    !hidePriorEvent &&
    !ctx.photosOnly &&
    Boolean(ctx.storePrepKit && storePrepKitHasContent(ctx.storePrepKit));
  const hasPrepStockRisk =
    hasPrepKit && storePrepKitShouldStartOpen(ctx.storePrepKit);
  const hasBrandReadiness =
    !hidePriorEvent &&
    !ctx.photosOnly &&
    Boolean(
      ctx.brandReadiness &&
        ctx.brandReadiness.hasHub &&
        ((ctx.brandReadiness.hasQuiz && !ctx.brandReadiness.certified) ||
          (ctx.brandReadiness.missingCredentials?.length ?? 0) > 0 ||
          ctx.brandReadiness.certified),
    );
  const hasProgramSwitch =
    identified &&
    !ctx.photosOnly &&
    showProgramSwitch({
      programs: ctx.eventTypes,
      currentId: ctx.event?.eventType?.id,
      hasRecap,
      timesheetOnly: Boolean(ctx.timesheetOnly),
      recapQueued: Boolean(readPendingRecap(code)),
      leftover: Boolean(priorDaySession),
    });
  const hasStoreFix =
    identified &&
    !ctx.photosOnly &&
    showStoreFix({
      state: ctx.session?.storeChange,
      clockState,
      hasRecap,
      recapOnly: Boolean(ctx.recapOnly),
      recapQueued: Boolean(readPendingRecap(code)),
      leftover: Boolean(priorDaySession),
    });
  const hasRecapPreview =
    identified &&
    !ctx.photosOnly &&
    clockState === "not_started" &&
    !ctx.recapOnly &&
    !hasRecap &&
    Boolean(previewFromContext(ctx));
  const prepItemCount =
    resources.length +
    (hasPrepKit ? 1 : 0) +
    (hasBrandReadiness ? 1 : 0) +
    (hasProgramSwitch ? 1 : 0) +
    (hasStoreFix ? 1 : 0) +
    (hasRecapPreview ? 1 : 0);

  return (
    <Shell brand={ctx.brand}>
      <div style={{ width: "100%", maxWidth: 560 }}>
        {hidePriorEvent ? null : <Header ctx={ctx} />}
        {hidePriorEvent ? null : (
          <CheckinStepBar
            accent={accent}
            steps={checkinSteps({
              identified,
              clockState: ctx.session?.clock.state,
              hasRecap,
              recapOnly: Boolean(ctx.recapOnly),
              timesheetOnly: Boolean(ctx.timesheetOnly),
              photosOnly: Boolean(ctx.photosOnly),
            })}
          />
        )}
        {!identified && (ctx.timesheetOnly || ctx.photosOnly) && !ctx.recapOnly ? (
          <Suspense fallback={null}>
            <TimesheetIdentify
              code={code}
              accent={accent}
              storeKey={storeKey}
              onDone={setToken}
              eventTypes={ctx.photosOnly ? [] : ctx.eventTypes || []}
              programPickerTitle={ctx.photosOnly ? "" : ctx.programPickerTitle || ""}
              photosOnly={Boolean(ctx.photosOnly)}
            />
          </Suspense>
        ) : !identified ? (
          <IdentifyStep
            code={code}
            accent={accent}
            storeKey={storeKey}
            onDone={setToken}
            needsEventDetails={Boolean(ctx.needsEventDetails)}
            recapOnly={Boolean(ctx.recapOnly)}
            recentLocations={ctx.recentLocations || []}
            locationMode={ctx.locationMode || "address"}
            markets={ctx.markets || []}
            eventTypes={ctx.eventTypes || []}
            programPickerTitle={ctx.programPickerTitle || ""}
            storeNameRequiredByDefault={Boolean(ctx.storeNameRequired)}
            onPreviewRecap={
              ctx.recapOnly || ctx.timesheetOnly
                ? undefined
                : (programId) => setPreviewOpen({ programId })
            }
          />
        ) : (
          <CheckedInFlow
            code={code}
            token={token as string}
            ctx={ctx}
            accent={accent}
            clockState={clockState}
            hasRecap={hasRecap}
            onRefresh={refresh}
            onStartAnother={startAnother}
            onPriorRecapOpen={setPriorRecapOpen}
            programSwitching={programSwitching}
            programEpoch={programEpoch}
          />
        )}

        {/* Secondary pre-shift guides, store prep kit, readiness, and shift adjustments
            sit cleanly below the primary Clock In / active shift action in a 1-tap drawer. */}
        {!ctx.photosOnly && prepItemCount > 0 ? (
          <section
            aria-label="Shift prep and resources"
            style={{
              ...card,
              marginTop: 12,
              padding: 0,
              overflow: "hidden",
            }}
          >
            <button
              type="button"
              data-testid="checkin-shift-prep-toggle"
              aria-expanded={prepOpen}
              onClick={() => {
                setPrepViewed(true);
                setPrepOpen((prev) => !prev);
              }}
              style={{
                width: "100%",
                minHeight: 54,
                padding: "12px 16px",
                background: "transparent",
                border: "none",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                textAlign: "left",
                cursor: "pointer",
                color: "#1c1917",
                font: "inherit",
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 14.5, fontWeight: 700, color: "#1c1917" }}>
                    Shift prep &amp; resources
                  </span>
                  {hasPrepStockRisk ? (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: "#fffbeb",
                        color: "#92400e",
                        border: "1px solid rgba(180, 83, 9, 0.35)",
                      }}
                    >
                      Stock alert
                    </span>
                  ) : null}
                </div>
                <div style={{ fontSize: 12.5, color: "#57534e", marginTop: 2 }}>
                  {prepOpen
                    ? "Tap to collapse shift materials"
                    : "Guides, store notes & shift options"}
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                <span
                  data-testid="checkin-shift-prep-badge"
                  aria-label={`${prepItemCount} ${prepViewed ? "" : "unread "}prep ${prepItemCount === 1 ? "item" : "items"}`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    minWidth: 24,
                    height: 24,
                    padding: "0 8px",
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 700,
                    fontVariantNumeric: "tabular-nums",
                    background: !prepViewed
                      ? hasPrepStockRisk
                        ? "#b45309"
                        : "#1c1917"
                      : "rgba(28, 25, 23, 0.08)",
                    color: !prepViewed ? "#ffffff" : "#44403c",
                  }}
                >
                  {prepItemCount}
                </span>
                <ChevronDown
                  size={18}
                  strokeWidth={2}
                  aria-hidden="true"
                  style={{
                    color: "#57534e",
                    transition: "transform 180ms ease",
                    transform: prepOpen ? "rotate(180deg)" : "rotate(0deg)",
                  }}
                />
              </div>
            </button>
            {prepOpen ? (
              <div
                data-testid="checkin-shift-prep-body"
                style={{
                  padding: "4px 16px 16px",
                  borderTop: "1px solid rgba(28, 25, 23, 0.08)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                {resources.length > 0 ? (
                  <div style={{ marginTop: 10 }}>
                    <ResourceButtons resources={resources} accent={accent} />
                  </div>
                ) : null}
                {hasPrepKit && ctx.storePrepKit ? (
                  <Suspense fallback={null}>
                    <StorePrepKitCard
                      kit={ctx.storePrepKit}
                      accent={accent}
                      origin={apiOrigin()}
                      code={code}
                      session={token}
                    />
                  </Suspense>
                ) : null}
                {hasBrandReadiness && ctx.brandReadiness ? (
                  <Suspense fallback={null}>
                    <BrandReadinessCard
                      code={code}
                      sessionToken={token}
                      readiness={ctx.brandReadiness}
                      onUploaded={() => void refresh()}
                    />
                  </Suspense>
                ) : null}
                {hasProgramSwitch ? (
                  <Suspense fallback={null}>
                    <ProgramSwitch
                      code={code}
                      token={token as string}
                      ctx={ctx}
                      accent={accent}
                      onSwitchStart={() => setProgramSwitching(true)}
                      onSwitchEnd={async (changed) => {
                        if (changed) {
                          await refresh();
                          setProgramEpoch((n) => n + 1);
                        }
                        setProgramSwitching(false);
                      }}
                    />
                  </Suspense>
                ) : null}
                {hasStoreFix ? (
                  <Suspense fallback={null}>
                    <StoreFix
                      code={code}
                      token={token as string}
                      ctx={ctx}
                      accent={accent}
                      onMoved={refresh}
                    />
                  </Suspense>
                ) : null}
                {hasRecapPreview ? (
                  <RecapPreviewButton onClick={() => setPreviewOpen({ programId: null })} />
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}

        {hidePriorEvent ? null : (
          <div style={{ marginTop: 12 }}>
            <CheckinInstallBanner accent={accent} />
          </div>
        )}
        <p style={{ fontSize: 11, opacity: 0.4, marginTop: 22, textAlign: "center" }}>
          Spark by Ignite
        </p>
      </div>
      {previewOpen && !ctx.photosOnly ? (
        <RecapPreviewSheet
          code={code}
          programId={previewOpen.programId}
          // After identify the page holds the event's real form; before it,
          // the sheet asks the public preview endpoint.
          payload={identified ? previewFromContext(ctx) : null}
          accent={accent}
          onClose={closePreview}
        />
      ) : null}
    </Shell>
  );
}

// ── Header ────────────────────────────────────────────────────────────────
function Header({ ctx }: { ctx: Context }) {
  const ev = ctx.event;
  // A standing tenant link has no event until the BA picks a store, so the
  // title says what's about to happen. The brand mark lives in the chrome
  // (same TenantLogo as /spark-form), not as shouting name copy here.
  if (!ev) {
    if (ctx.recapOnly) {
      return (
        <div style={{ marginBottom: 12 }}>
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: "2px 0 2px", lineHeight: 1.15 }}>File a recap</h1>
          <div style={{ color: "#44403c", fontSize: 13, opacity: 1 }}>
            {recapOnlyIntro({ hasPrograms: (ctx.eventTypes?.length ?? 0) > 1 })}
          </div>
        </div>
      );
    }
    return (
      <div style={{ marginBottom: 12 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: "2px 0 2px", lineHeight: 1.15 }}>Start your shift</h1>
        <div style={{ color: "#44403c", fontSize: 13, opacity: 1 }}>
          {ctx.timesheetOnly
            ? TIMESHEET_INTRO
            : ctx.photosOnly
              ? PHOTOS_ONLY_INTRO
              : "Clock in, work, then file your recap — all from this page."}
        </div>
      </div>
    );
  }
  // Date from `date`, time ONLY from a real `startTime`. A walk-in event has
  // no scheduled start, and its date is stored at noon UTC — coalescing the
  // two used to render "Sat, Aug 1 · 5 AM" for a shift with no start time.
  const dayISO = ev.date || ev.startTime;
  const when = dayISO
    ? new Date(dayISO).toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        // The date is a UTC-noon marker; read it back in UTC so it can't slip
        // a day for a BA west of Greenwich.
        timeZone: ev.date && !ev.startTime ? "UTC" : undefined,
      })
    : "";
  const window_ = ev.startTime
    ? `${fmtTime(ev.startTime)}${ev.endTime ? `–${fmtTime(ev.endTime)}` : ""}`
    : "";
  return (
    <div style={{ marginBottom: 12 }}>
      <h1 style={{ fontSize: 22, fontWeight: 800, margin: "2px 0 2px", lineHeight: 1.15 }}>{ev.name}</h1>
      <div style={{ color: "#44403c", fontSize: 13, opacity: 1 }}>
        {when}
        {when && window_ ? " · " : ""}
        {window_}
      </div>
      {ev.address ? (
        <div style={{ color: "#44403c", fontSize: 13, opacity: 1, marginTop: 2 }}>
          <MapAddressLink address={ev.address} />
        </div>
      ) : null}
    </div>
  );
}

function mapsHref(address: string): string {
  return `https://maps.google.com/?q=${encodeURIComponent(address.trim())}`;
}

function MapAddressLink({
  address,
  style,
}: {
  address: string;
  style?: CSSProperties;
}) {
  return (
    <a
      href={mapsHref(address)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      title={`Open ${address} in Maps`}
      style={{
        color: "inherit",
        textDecoration: "underline",
        textUnderlineOffset: 3,
        textDecorationColor: "rgba(28, 25, 23, 0.35)",
        ...style,
      }}
    >
      {address}
    </a>
  );
}


/** Live tabular elapsed shift duration badge or centered hero lockup shown while clocked in. */
export function ShiftElapsedBadge({
  clockInAt,
  nowMs,
  variant = "badge",
  queued = false,
}: {
  clockInAt: string;
  nowMs?: number;
  variant?: "badge" | "hero";
  queued?: boolean;
}) {
  const [tickNowMs, setTickNowMs] = useState(() => nowMs ?? Date.now());
  useEffect(() => {
    if (nowMs !== undefined) return;
    const id = window.setInterval(() => setTickNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [nowMs]);

  const startMs = new Date(clockInAt).getTime();
  if (!Number.isFinite(startMs)) return null;
  const effectiveNowMs = nowMs ?? tickNowMs;
  const totalSeconds = Math.max(0, Math.floor((effectiveNowMs - startMs) / 1000));
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const formatted = `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  if (variant === "hero") {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          marginTop: 10,
          padding: "18px 14px 16px",
          borderRadius: 14,
          background: "#faf7f1",
          border: "1px solid rgba(28, 25, 23, 0.08)",
        }}
      >
        <div
          data-testid="checkin-elapsed-timer"
          aria-label={`Elapsed shift time ${hrs} hours ${mins} minutes`}
          style={{
            fontFamily:
              "'Space Grotesk', 'Space Grotesk Fallback', system-ui, -apple-system, sans-serif",
            fontSize: "clamp(40px, 11vw, 52px)",
            fontWeight: 700,
            lineHeight: 1.04,
            letterSpacing: "-0.03em",
            fontVariantNumeric: "tabular-nums",
            color: "#14160f",
          }}
        >
          {formatted}
        </div>
        <span
          data-testid="checkin-hero-status-pill"
          style={{
            marginTop: 10,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "5px 12px",
            borderRadius: 999,
            fontSize: 11.5,
            fontWeight: 700,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            background: queued
              ? "rgba(180, 83, 9, 0.12)"
              : "var(--spark-ok-bg, rgba(63, 92, 18, 0.11))",
            color: queued ? "#92400e" : "var(--spark-ok-ink, #2b4c08)",
            border: queued
              ? "1px solid rgba(180, 83, 9, 0.28)"
              : "1px solid var(--spark-ok-border, rgba(63, 92, 18, 0.28))",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 7,
              height: 7,
              borderRadius: 999,
              background: queued ? "#d97706" : "var(--spark-ok-ink, #2b4c08)",
              flexShrink: 0,
            }}
          />
          <span>{queued ? "ON THE CLOCK · SAVED ON DEVICE" : "ON THE CLOCK"}</span>
        </span>
      </div>
    );
  }

  return (
    <span
      data-testid="checkin-elapsed-timer"
      aria-label={`Elapsed shift time ${hrs} hours ${mins} minutes`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        borderRadius: 999,
        background: "var(--spark-ok-bg, rgba(63, 92, 18, 0.11))",
        border: "1px solid var(--spark-ok-border, rgba(63, 92, 18, 0.28))",
        color: "var(--spark-ok-ink, #2b4c08)",
        fontFamily:
          "'Space Grotesk', 'Space Grotesk Fallback', system-ui, -apple-system, sans-serif",
        fontSize: 13.5,
        fontWeight: 700,
        letterSpacing: "-0.01em",
        fontVariantNumeric: "tabular-nums",
        whiteSpace: "nowrap",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 6,
          height: 6,
          borderRadius: 999,
          background: "var(--spark-ok-ink, #2b4c08)",
          flexShrink: 0,
        }}
      />
      <span>{formatted}</span>
    </span>
  );
}

// ── Steps 2-4: clock in/out + recap ─────────────────────────────────────────
function CheckedInFlow({
  code,
  token,
  ctx,
  accent,
  clockState,
  hasRecap,
  onRefresh,
  onStartAnother,
  onPriorRecapOpen,
  programSwitching = false,
  programEpoch = 0,
}: {
  code: string;
  token: string;
  ctx: Context;
  accent: string;
  clockState: Clock["state"];
  /** False = nothing changed: something is still waiting to send. */
  onStartAnother: () => boolean;
  hasRecap: boolean;
  onRefresh: () => Promise<void>;
  onPriorRecapOpen: (open: boolean) => void;
  /** A program switch is running: keep the recap form closed. */
  programSwitching?: boolean;
  /** Bumped after a switch so the recap form remounts on the new form. */
  programEpoch?: number;
}) {
  const today = todayISO();
  // Time-sheet-only: a clock with no recap. Every recap path below is off.
  const ts = Boolean(ctx.timesheetOnly) && !ctx.recapOnly;
  // Unbranded photos-only link: clock in/out + add pictures only.
  const photosOnly = Boolean(ctx.photosOnly) && !ctx.recapOnly;
  // Prior calendar day restored from an earlier visit: the gate is the page
  // until they open that recap. A date picked on this visit is not leftover.
  const leftover =
    !ts &&
    ctx.mode === "tenant" &&
    showNewDayGate({
      eventDate: ctx.event?.date,
      today,
      chosen: readChosenShiftDate(code),
    });
  const pastDay = isPastDayWalkupSession(ctx.event?.date, ctx.event?.startTime);
  // Second shift is Feel Free + same calendar day only. A prior-day session
  // never presents as a second shift, including while they finish that recap.
  const secondShiftOk = supportsStandingSecondShift({
    mode: ctx.mode,
    brand: ctx.brand,
    recapOnly: ctx.recapOnly,
    eventDate: ctx.event?.date,
    today,
  });
  const [busy, setBusy] = useState<"" | "in" | "out">("");
  const [inPhase, setInPhase] = useState<ActionPhase>("idle");
  // Recap-only first landing must still go through payable mileage when enabled
  // — jumping straight to RecapForm used to 400 with needs_payable_mileage.
  // Past-day sessions also skip the clock UI and open the recap directly.
  const bootRecapOnly = Boolean(ctx.recapOnly) && !hasRecap && !leftover;
  const bootPastRecap = !ts && pastDay && !hasRecap && !leftover;
  const bootNeedMiles =
    (bootRecapOnly || bootPastRecap) &&
    shouldCollectPayableMileage({
      brand: ctx.brand,
      payableMileage: ctx.session?.payableMileage,
    }) &&
    !payableMileageComplete(ctx.session?.payableMileage) &&
    !readPendingMileage(code);
  const [showRecap, setShowRecap] = useState(
    () => (bootRecapOnly || bootPastRecap) && !bootNeedMiles,
  );
  const [showMileageStep, setShowMileageStep] = useState(() => bootNeedMiles);
  const [payableMileage, setPayableMileage] = useState<PayableMileageState | null>(
    () => {
      const base = ctx.session?.payableMileage ?? null;
      const pending = readPendingMileage(code);
      if (!pending || !base) return base;
      return { ...base, claim: provisionalClaimFromPending(pending) };
    },
  );
  // Locked in when mileage step saves — avoids RecapForm mounting before
  // setPayableMileage commits (Alicia had to re-type required Mileage).
  const [confirmedPayableMiles, setConfirmedPayableMiles] = useState<number | null>(
    () => {
      if (bootNeedMiles) return null;
      const pending = readPendingMileage(code);
      if (pending) return pending.provisionalMiles;
      const c = ctx.session?.payableMileage?.claim;
      return c?.completed && Number.isFinite(c.payableMiles) ? c.payableMiles : null;
    },
  );
  const [recapAsNew, setRecapAsNew] = useState(false);
  const computeDraftWaiting = useCallback(
    () =>
      hasRecapDraft(code, token) ||
      draftHasAnswers(ctx.session?.recapDraft) ||
      hasSavedLiveCounterActivity(code, token),
    [code, token, ctx.session?.recapDraft],
  );
  const openRecap = (asNew: boolean) => {
    setRecapAsNew(asNew);
    if (asNew) {
      setConfirmedPayableMiles(null);
      clearPendingMileage(code);
      setQueuedMileage(null);
    } else if (!ts) {
      syncLiveCounterToRecapDraft({
        code,
        token,
        template: ctx.template ?? null,
        serverDraft: ctx.session?.recapDraft ?? null,
      });
    }
    const needMiles = shouldCollectPayableMileage({
      brand: ctx.brand,
      payableMileage: payableMileage ?? ctx.session?.payableMileage,
    });
    // Second / another filing always re-collects; first shift reuses a saved claim
    // (or an offline provisional still waiting to flush).
    const complete =
      !asNew &&
      (Boolean(readPendingMileage(code)) ||
        payableMileageComplete(payableMileage ?? ctx.session?.payableMileage, {
          forceNew: false,
        }));
    if (needMiles && !complete) {
      setShowMileageStep(true);
      setShowRecap(false);
      return;
    }
    setShowMileageStep(false);
    setShowRecap(true);
  };
  const [msg, setMsg] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [queuedClock, setQueuedClock] = useState<PendingClockIn | null>(() =>
    readPendingClock(code),
  );
  // A queued punch the server refused for good (see offlineClock.ts). Shown
  // until dismissed so the hours get fixed by a lead instead of vanishing.
  const [lostPunch, setLostPunch] = useState<LostPunch | null>(() =>
    readLostPunch(code),
  );
  const [queuedClockOut, setQueuedClockOut] = useState<PendingClockOut | null>(
    () => readPendingClockOut(code),
  );
  const [queuedRecap, setQueuedRecap] = useState<PendingRecap | null>(() =>
    readPendingRecap(code),
  );
  const [partialPhotoWarning, setPartialPhotoWarning] =
    useState<PartialPhotoWarning | null>(() => readPartialPhotoWarning(code));
  const [queuedMileage, setQueuedMileage] = useState<PendingMileage | null>(() =>
    readPendingMileage(code),
  );
  const [queuedRoaming, setQueuedRoaming] = useState<PendingRoamingAction[]>(() =>
    readPendingRoaming(code),
  );
  const [sendingQueuedRecap, setSendingQueuedRecap] = useState(false);
  const [queueDrawerOpen, setQueueDrawerOpen] = useState(false);
  const [retryingQueue, setRetryingQueue] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine !== false,
  );
  useEffect(() => {
    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    window.addEventListener("online", onUp);
    window.addEventListener("offline", onDown);
    return () => {
      window.removeEventListener("online", onUp);
      window.removeEventListener("offline", onDown);
    };
  }, []);
  // Bumped to remount RecapForm after it adopts an earlier session's draft.
  const [recapFormKey, setRecapFormKey] = useState(0);
  // Local draft (typed answers or live shift tallies) — same phone, same session token.
  // Lets the clocked-in CTA say Continue instead of File when they already started.
  const [draftWaiting, setDraftWaiting] = useState(() => computeDraftWaiting());
  useEffect(() => {
    setDraftWaiting(computeDraftWaiting());
  }, [computeDraftWaiting, showRecap]);
  // The phone reloaded the page while the recap was open (usually the camera
  // — see photoDraft.ts): put the BA back in it, photos and all. A "File
  // another" form isn't reopened as an edit of the filed recap; it waits
  // behind its button, draft intact.
  useEffect(() => {
    if (showRecap || showMileageStep) return;
    // A restored prior-day shift must not reopen yesterday's report. The gate leads.
    // A date picked this visit is not that case — its recap should reopen.
    if (leftover || ts) return;
    const open = readOpenRecap(code, token);
    if (open === "existing" || (open === "new" && ctx.recapOnly)) openRecap(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    onPriorRecapOpen(showRecap || showMileageStep);
  }, [onPriorRecapOpen, showMileageStep, showRecap]);
  useEffect(() => {
    writeOpenRecap(code, token, showRecap ? (recapAsNew ? "new" : "existing") : null);
  }, [code, token, showRecap, recapAsNew]);
  // A queued clock-in is the shift they already started. Treat it as on the
  // clock so they can fill the recap offline instead of staring at Clock in.
  const effectiveClock: Clock["state"] =
    queuedClock && clockState === "not_started"
      ? "clocked_in"
      : queuedClockOut && clockState === "clocked_in"
        ? "clocked_out"
        : clockState;
  const clockInAt = queuedClock?.clockedInAt ?? ctx.session?.clock.clockInAt ?? null;

  const shiftActionsRef = useRef<HTMLDivElement | null>(null);
  const [shiftActionsAway, setShiftActionsAway] = useState(false);
  useEffect(() => {
    const node = shiftActionsRef.current;
    if (!node) {
      setShiftActionsAway(false);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setShiftActionsAway(entry ? !entry.isIntersecting : false),
      { threshold: 0.2 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [showRecap, showMileageStep, leftover, effectiveClock, hasRecap, pastDay, secondShiftOk]);

  const post = (path: string, body: Record<string, unknown>, timeoutMs?: number) =>
    fetchWithTimeout(
      `${apiOrigin()}/api/public/checkin/${encodeURIComponent(code)}/${path}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session: token, ...body }),
      },
      timeoutMs ?? CLOCK_FETCH_TIMEOUT_MS,
    );

  // A refused recap from an earlier check-in on this link can still be on
  // the phone (see startAnother). It is not this shift's recap to edit.
  const ownQueuedRecap = queuedRecap && queuedRecap.token === token ? queuedRecap : null;
  // Set when a switch was refused because something is still unsent. The
  // notice is derived from the live queue state, so it clears itself the
  // moment the last item sends.
  const [switchAsked, setSwitchAsked] = useState<"" | "switch stores" | "try again">("");
  const switchBlockedMsg = switchAsked
    ? unsentWorkMessage(
        {
          clockIn: Boolean(queuedClock),
          clockOut: Boolean(queuedClockOut),
          mileage: Boolean(queuedMileage),
          recap: Boolean(queuedRecap && !queuedRecap.rejected),
          rejectedRecap: Boolean(queuedRecap?.rejected),
        },
        switchAsked,
      )
    : null;
  const switchNotice = switchBlockedMsg ? (
    <p role="alert" style={{ ...errText, color: "#92400e", fontSize: 14, lineHeight: 1.4 }}>
      {switchBlockedMsg}
    </p>
  ) : null;
  /** True (and says why on screen) when leaving this check-in must wait. */
  const blockIfUnsent = (then: "switch stores" | "try again" = "switch stores"): boolean => {
    if (!hasUnsentWork(readUnsentWork(code))) return false;
    // Re-read the queues: fresh objects re-run the flush effect below, so
    // the wait is as short as the signal allows.
    setQueuedClock(readPendingClock(code));
    setQueuedClockOut(readPendingClockOut(code));
    setQueuedMileage(readPendingMileage(code));
    setQueuedRecap(readPendingRecap(code));
    setSwitchAsked(then);
    return true;
  };
  const requestStartAnother = (): boolean => {
    if (blockIfUnsent()) return false;
    if (onStartAnother()) return true;
    // Something was queued between the two reads: say so rather than
    // leaving a button that appears to do nothing.
    blockIfUnsent();
    return false;
  };

  const clearClockIn = async () => {
    setMsg(null);
    // Before the server call: clearing the clock and then refusing to leave
    // would strand them half way.
    if (blockIfUnsent("try again")) return;
    setClearing(true);
    const mustClose = effectiveClock === "clocked_in";
    try {
      const res = await post("clear-clock", {});
      if (mustClose && !res.ok && res.status !== 401) {
        setMsg(CLEAR_LEFTOVER_ERROR);
        setClearing(false);
        return;
      }
    } catch {
      if (mustClose) {
        setMsg(CLEAR_LEFTOVER_ERROR);
        setClearing(false);
        return;
      }
    }
    if (!onStartAnother()) {
      blockIfUnsent("try again");
      setClearing(false);
    }
  };

  const queueOfflineIn = (
    coords: { latitude?: number; longitude?: number },
    tappedAt: string,
    confirmFar?: boolean,
  ) => {
    const row = enqueueClockIn({
      code,
      token,
      clockedInAt: tappedAt,
      ...coords,
      ...(confirmFar ? { confirmFar: true } : {}),
    });
    setQueuedClock(row);
    requestCheckinBackgroundSync();
    setMsg(offlineClockBanner(row.clockedInAt));
  };

  const queueOfflineOut = (
    coords: { latitude?: number; longitude?: number },
    tappedAt: string,
  ) => {
    const row = enqueueClockOut({
      code,
      token,
      clockedOutAt: tappedAt,
      ...coords,
    });
    setQueuedClockOut(row);
    requestCheckinBackgroundSync();
    setMsg(offlineClockOutBanner(row.clockedOutAt));
  };

  const tryFlushPending = useCallback(async () => {
    const result = await flushPendingClock({
      code,
      postClock: async (body) => {
        const res = await post("clock", body);
        let alreadyIn = false;
        try {
          const json = (await res.clone().json()) as { alreadyIn?: boolean; clock?: Clock };
          alreadyIn = Boolean(json.alreadyIn || json.clock?.state === "clocked_in");
        } catch {
          /* body may be empty on a gateway error */
        }
        return { ok: res.ok, status: res.status, alreadyIn };
      },
    });
    if (result === "rejected") {
      reportFieldIssue({
        origin: apiOrigin(),
        code,
        kind: "punch_not_saved",
        detail: "queued clock-in refused",
        session: token,
      });
      setQueuedClock(readPendingClock(code));
      setLostPunch(readLostPunch(code));
      await onRefresh();
    }
    if (result === "flushed" || result === "already") {
      setQueuedClock(readPendingClock(code));
      await onRefresh();
    }
    return result;
    // `post` closes over code+token, which are stable for this session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, token, onRefresh]);

  const tryFlushClockOut = useCallback(async () => {
    const result = await flushPendingClockOut({
      code,
      postClock: async (body) => {
        const res = await post("clock", body);
        let alreadyOut = false;
        try {
          const json = (await res.clone().json()) as {
            alreadyOut?: boolean;
            clock?: Clock;
          };
          alreadyOut = Boolean(json.alreadyOut);
        } catch {
          /* body may be empty on a gateway error */
        }
        return { ok: res.ok, status: res.status, alreadyOut };
      },
    });
    if (result === "rejected") {
      reportFieldIssue({
        origin: apiOrigin(),
        code,
        kind: "punch_not_saved",
        detail: "queued clock-out refused",
        session: token,
      });
      setQueuedClockOut(readPendingClockOut(code));
      setLostPunch(readLostPunch(code));
    }
    if (result === "flushed" || result === "already") {
      setQueuedClockOut(readPendingClockOut(code));
      await onRefresh();
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, token, onRefresh]);

  const tryFlushMileage = useCallback(async () => {
    const result = await flushPendingMileage({
      code,
      postMileage: async (body) => {
        const res = await post("payable-mileage", body);
        let claim: PayableMileageClaim | null | undefined;
        try {
          const json = (await res.clone().json()) as {
            claim?: PayableMileageClaim;
            payableMileage?: PayableMileageState;
          };
          claim = json.claim ?? json.payableMileage?.claim ?? null;
          if (json.payableMileage) setPayableMileage(json.payableMileage);
        } catch {
          /* gateway */
        }
        return { ok: res.ok, status: res.status, claim };
      },
    });
    setQueuedMileage(readPendingMileage(code));
    if (result === "flushed" || result === "already") {
      await onRefresh();
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, token, onRefresh]);

  const tryFlushRoaming = useCallback(async () => {
    const result = await flushPendingRoaming({
      code,
      postAction: async (path, body) => {
        const res = await post(path, body);
        return { ok: res.ok, status: res.status };
      },
    });
    setQueuedRoaming(readPendingRoaming(code));
    if (result === "flushed" || result === "partial") {
      await onRefresh();
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, token, onRefresh]);

  const tryFlushRecap = useCallback(async () => {
    const result = await flushQueuedRecap(code);
    if (result === "rejected") {
      const refused = readPendingRecap(code);
      reportFieldIssue({
        origin: apiOrigin(),
        code,
        kind: "recap_submit_failed",
        detail: `queued recap refused (${refused?.rejected?.status ?? "?"})`,
        session: token,
      });
      setQueuedRecap(refused);
    }
    if (result === "flushed" || result === "already") {
      setQueuedRecap(readPendingRecap(code));
      setPartialPhotoWarning(readPartialPhotoWarning(code));
      await onRefresh();
    }
    return result;
  }, [code, token, onRefresh]);

  useEffect(() => {
    if (
      !queuedClock &&
      !queuedClockOut &&
      !queuedRecap &&
      !queuedMileage &&
      queuedRoaming.length === 0
    ) {
      return;
    }
    requestCheckinBackgroundSync();
    const run = () => {
      void (async () => {
        if (queuedClock) await tryFlushPending();
        if (queuedClockOut) await tryFlushClockOut();
        if (queuedMileage) await tryFlushMileage();
        if (queuedRoaming.length > 0) await tryFlushRoaming();
        // A refused recap waits for the BA's Try again; flushing it here
        // would only re-read the same refusal on every tick.
        if (queuedRecap && !queuedRecap.rejected) await tryFlushRecap();
      })();
    };
    const onOnline = () => run();
    window.addEventListener("online", onOnline);
    const onVis = () => {
      if (document.visibilityState === "visible") run();
    };
    const onSwMessage = (ev: MessageEvent) => {
      if (ev.data && typeof ev.data === "object" && ev.data.type === CHECKIN_SYNC_MESSAGE) {
        run();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    navigator.serviceWorker?.addEventListener?.("message", onSwMessage);
    run();
    // Keep trying on a backoff while the page is up; a refused recap waits
    // for the BA instead (see above).
    let attempt = 0;
    let timer: number | undefined;
    const schedule = () => {
      timer = window.setTimeout(() => {
        if (document.visibilityState === "visible") run();
        attempt += 1;
        schedule();
      }, queueRetryDelayMs(attempt));
    };
    if (
      queuedClock ||
      queuedClockOut ||
      queuedMileage ||
      queuedRoaming.length > 0 ||
      (queuedRecap && !queuedRecap.rejected)
    ) {
      schedule();
    }
    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVis);
      navigator.serviceWorker?.removeEventListener?.("message", onSwMessage);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [
    queuedClock,
    queuedClockOut,
    queuedRecap,
    queuedMileage,
    queuedRoaming.length,
    tryFlushPending,
    tryFlushClockOut,
    tryFlushMileage,
    tryFlushRoaming,
    tryFlushRecap,
  ]);

  // While the BA is ON THE CLOCK and this page is open, drop a location pin
  // every few minutes so ops can see they're on site rather than only having
  // the two clock punches.
  //
  // HONEST LIMIT: mobile browsers suspend timers when the tab is backgrounded
  // or the screen locks, so this is a trail for as long as the page is in
  // front of them — NOT continuous background tracking. Only the native app
  // can do that. Don't sell this to a client as full-shift tracking.
  //
  // The server independently refuses any ping when the BA isn't clocked in,
  // so a page left open in a pocket after clock-out records nothing.
  useEffect(() => {
    if (clockState !== "clocked_in") return;
    if (!navigator.geolocation) return;

    let stopped = false;
    const sendPing = () => {
      if (stopped || document.visibilityState !== "visible") return;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (stopped) return;
          void post("ping", {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          }).catch(() => {
            /* a dropped pin is never worth interrupting the BA */
          });
        },
        () => {
          /* denied or unavailable — clocking still works, just no trail */
        },
        { enableHighAccuracy: false, timeout: 15000, maximumAge: 120000 },
      );
    };

    sendPing();
    const id = window.setInterval(sendPing, 3 * 60 * 1000);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
    // `post` is recreated each render but closes only over code+token, which
    // are stable for the life of this component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clockState, code, token]);

  const [geofencePrompt, setGeofencePrompt] = useState<{
    message: string;
    mismatchMiles: number | null;
    coords: { latitude?: number; longitude?: number };
    tappedAt: string;
  } | null>(null);

  useEscapeClose(Boolean(geofencePrompt), () => setGeofencePrompt(null), {
    priority: LAYER_PRIORITY.TOP,
  });

  const clock = async (
    kind: "in" | "out",
    opts?: {
      confirmFar?: boolean;
      overrideCoords?: { latitude?: number; longitude?: number };
      tappedAt?: string;
    },
  ) => {
    const confirmFar = Boolean(opts?.confirmFar);
    setMsg(null);
    if (confirmFar) setGeofencePrompt(null);
    setBusy(kind);
    if (kind === "in") setInPhase("pending");
    if (kind === "out" && !ts) {
      syncLiveCounterToRecapDraft({
        code,
        token,
        template: ctx.template ?? null,
        serverDraft: ctx.session?.recapDraft ?? null,
      });
      setDraftWaiting(computeDraftWaiting());
    }
    const tappedAt = opts?.tappedAt ?? new Date().toISOString();
    // Evidence that the button was pressed, sent before anything can fail.
    // If the punch itself never lands, staff can still see the attempt.
    reportFieldIssue({
      origin: apiOrigin(),
      code,
      kind: "punch_tapped",
      detail: `clock ${kind} ${tappedAt}${confirmFar ? " confirmFar" : ""}`,
      session: token,
    });
    // Second shift (or any new punch after a filed recap): never reuse a
    // leftover offline queue — that idempotency key can no-op the clock-in
    // and leave the BA stuck on "You're all set".
    const startingFreshShift = kind === "in" && hasRecap;
    if (startingFreshShift && queuedClock) {
      clearPendingClock(code);
      setQueuedClock(null);
    }
    if (kind === "in" && queuedClockOut) {
      clearPendingClockOut(code);
      setQueuedClockOut(null);
    }
    // Best-effort geolocation — clocking works even if it's denied/unavailable.
    const withCoords = async (coords: { latitude?: number; longitude?: number }) => {
      try {
        if (kind === "out" && queuedClock) {
          const flushed = await tryFlushPending();
          if (flushed === "retry") {
            setMsg(offlineClockBanner(queuedClock.clockedInAt));
            return;
          }
        }
        const useQueued = kind === "in" && !startingFreshShift && queuedClock;
        const useQueuedOut = kind === "out" && queuedClockOut;
        const res = await post("clock", {
          kind,
          ...coords,
          ...(kind === "in"
            ? {
                clockedInAt: useQueued ? queuedClock.clockedInAt : tappedAt,
                ...(useQueued ? { idempotencyKey: queuedClock.id } : {}),
                ...(confirmFar ? { confirmFar: true } : {}),
              }
            : {
                clockedOutAt: useQueuedOut ? queuedClockOut.clockedOutAt : tappedAt,
                occurredAt: useQueuedOut ? queuedClockOut.clockedOutAt : tappedAt,
                ...(useQueuedOut ? { idempotencyKey: queuedClockOut.id } : {}),
              }),
        });
        let json: {
          message?: string;
          code?: string;
          error?: string;
          geofenceMismatchMiles?: number | null;
          alreadyIn?: boolean;
          alreadyOut?: boolean;
          clock?: Clock;
        } = {};
        try {
          json = (await res.json()) as typeof json;
        } catch {
          json = {};
        }
        if (!res.ok) {
          if (kind === "in") {
            const prompt = parseClockInGeofencePrompt(
              res.status,
              json,
              ctx.event?.name || ctx.event?.address,
            );
            if (prompt) {
              setInPhase("idle");
              setGeofencePrompt({
                message: prompt.message,
                mismatchMiles: prompt.mismatchMiles,
                coords,
                tappedAt,
              });
              return;
            }
          }
          if (kind === "in" && isOfflineClockFailure({ status: res.status })) {
            setInPhase("success");
            await holdActionSuccess();
            queueOfflineIn(coords, tappedAt, confirmFar);
            return;
          }
          if (kind === "out" && isOfflineClockFailure({ status: res.status })) {
            queueOfflineOut(coords, tappedAt);
            return;
          }
          if (kind === "in") setInPhase("idle");
          setMsg(json.message || "Couldn't record that.");
          return;
        }
        if (kind === "in") {
          // Online success must drop any pending row so a later second-shift
          // clock-in cannot replay the first shift's idempotency key.
          clearPendingClock(code);
          setQueuedClock(null);
          setGeofencePrompt(null);
          setInPhase("success");
          await holdActionSuccess();
        }
        if (kind === "out") {
          clearPendingClockOut(code);
          setQueuedClockOut(null);
        }
        await onRefresh();
      } catch (error) {
        if (kind === "in" && isOfflineClockFailure({ error })) {
          setInPhase("success");
          await holdActionSuccess();
          queueOfflineIn(coords, tappedAt, confirmFar);
          return;
        }
        if (kind === "out" && isOfflineClockFailure({ error })) {
          queueOfflineOut(coords, tappedAt);
          return;
        }
        if (kind === "in") setInPhase("idle");
        setMsg("Network error. Try again.");
      } finally {
        setBusy("");
      }
    };
    if (opts?.overrideCoords) {
      void withCoords(opts.overrideCoords);
    } else if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => void withCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        (geoErr) => {
          if (geoErr?.code === 1) {
            setGpsDenied(true);
            setShowLocationGuide(true);
          }
          reportFieldIssue({
            origin: apiOrigin(),
            code,
            kind: geoErr?.code === 1 ? "gps_denied" : "gps_timeout",
            detail: `clock ${kind}`,
            session: token,
          });
          void withCoords({});
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
      );
    } else {
      void withCoords({});
    }
  };

  // ── Drive (odometer) ──────────────────────────────────────────────────
  // One GPS fix on Start, one on Stop; the server routes between them over
  // real roads. NOT a live trail — mobile Safari stops giving us positions the
  // moment the screen locks, so a breadcrumb loop here would under-report the
  // drive while looking precise. The app is the only true tracker.
  const mileage = ctx.session?.mileage;
  const [driveBusy, setDriveBusy] = useState(false);
  const [gpsDenied, setGpsDenied] = useState(false);
  const [showLocationGuide, setShowLocationGuide] = useState(false);

  // ── Sampling stops ────────────────────────────────────────────────────
  // A roaming crew's event is the MARKET, so the individual spots need their
  // own record — and it has to be captured here, in the moment, not recalled
  // into the recap hours later. Torch (store sampling) never sees this card.
  const stops = ctx.session?.stops ?? [];
  const [stopBusy, setStopBusy] = useState(false);
  const [stopName, setStopName] = useState("");
  const showStopCard = shouldShowSamplingStopCard({
    clockState,
    locationMode: ctx.locationMode,
    brand: ctx.brand,
  });

  const drive = (action: "start" | "stop") => {
    setMsg(null);
    setDriveBusy(true);
    const kind = action === "start" ? "mileage_start" : "mileage_stop";
    const queueOfflineDrive = (coords: { latitude?: number; longitude?: number }) => {
      const next = enqueueRoamingAction({
        code,
        token,
        kind,
        ...coords,
      });
      setQueuedRoaming(next);
      requestCheckinBackgroundSync();
      setMsg(offlineRoamingBanner(kind));
    };
    const send = (coords: { latitude?: number; longitude?: number }) => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        queueOfflineDrive(coords);
        setDriveBusy(false);
        return;
      }
      void post(`mileage/${action}`, coords)
        .then(async (res) => {
          if (isOfflineClockFailure({ status: res.status })) {
            queueOfflineDrive(coords);
            return;
          }
          const json = await res.json();
          if (!res.ok) setMsg(json.message || "Couldn't update the drive.");
          else if (json.warning) setMsg(json.warning);
        })
        .catch((err) => {
          if (isOfflineClockFailure({ error: err })) {
            queueOfflineDrive(coords);
          } else {
            setMsg("Network error. Try again.");
          }
        })
        .finally(async () => {
          setDriveBusy(false);
          if (typeof navigator === "undefined" || navigator.onLine !== false) {
            await onRefresh();
          }
        });
    };
    if (!navigator.geolocation) {
      setDriveBusy(false);
      setMsg("This phone can't share location, so we can't log the drive.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        send({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        }),
      (geoErr) => {
        if (geoErr?.code === 1) {
          setGpsDenied(true);
          setShowLocationGuide(true);
        }
        // A Start with no fix is useless — refuse it rather than open a leg
        // that can never produce a distance. A Stop still goes through so the
        // BA is never stuck with a running timer.
        if (action === "start") {
          setDriveBusy(false);
          setMsg("Turn on location to log your drive.");
        } else {
          send({});
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  };

  const logStop = () => {
    setMsg(null);
    setStopBusy(true);
    const trimmedName = stopName.trim();
    const queueOfflineStop = (coords: { latitude?: number; longitude?: number }) => {
      const next = enqueueRoamingAction({
        code,
        token,
        kind: "sampling_stop",
        name: trimmedName,
        ...coords,
      });
      setQueuedRoaming(next);
      setStopName("");
      requestCheckinBackgroundSync();
      setMsg(offlineRoamingBanner("sampling_stop"));
    };
    const send = (coords: { latitude?: number; longitude?: number }) => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        queueOfflineStop(coords);
        setStopBusy(false);
        return;
      }
      void post("sampling-stop", { ...coords, name: stopName })
        .then(async (res) => {
          if (isOfflineClockFailure({ status: res.status })) {
            queueOfflineStop(coords);
            return;
          }
          const json = await res.json();
          if (!res.ok) setMsg(json.message || "Couldn't log that stop.");
          else setStopName("");
        })
        .catch((err) => {
          if (isOfflineClockFailure({ error: err })) {
            queueOfflineStop(coords);
          } else {
            setMsg("Network error. Try again.");
          }
        })
        .finally(async () => {
          setStopBusy(false);
          if (typeof navigator === "undefined" || navigator.onLine !== false) {
            await onRefresh();
          }
        });
    };
    if (!navigator.geolocation) {
      // No GPS is survivable — a typed name still records where they were.
      send({});
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        send({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        }),
      () => send({}),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  };

  const effectiveRoaming = deriveEffectiveRoamingState(
    Boolean(mileage?.active),
    queuedRoaming,
  );

  const pending = ctx.session?.pendingReview;
  // Never hardcode "Second shift" for forceNew — API resolves Second / Third /
  // Shift N from filed count. An explicit front label was overwriting shift-2
  // claims on third filings and prefilling leftover "file another" drafts.
  const activePayable =
    payableMileage ?? ctx.session?.payableMileage ?? null;

  const hasQueuedWork = Boolean(
    queuedClock ||
      queuedClockOut ||
      queuedMileage ||
      queuedRoaming.length > 0 ||
      (queuedRecap && !queuedRecap.rejected),
  );
  const hasRejectedWork = Boolean(lostPunch || queuedRecap?.rejected);
  const syncPill = deriveCheckinSyncPill({
    identified: true,
    isOnline,
    syncingNow: sendingQueuedRecap || retryingQueue || busy !== "",
    hasQueuedWork,
    hasRejectedWork,
    hasLocalDraft: draftWaiting,
    clockState: effectiveClock,
    hasRecap,
  });

  const queueInspectorItems: OfflineQueueInspectorItem[] = [];
  if (queuedClock) {
    queueInspectorItems.push({
      id: `clock-in-${queuedClock.id}`,
      kind: "clock",
      title: "Clock in",
      detail: `Saved at ${formatSavedClockTime(queuedClock.clockedInAt)}`,
    });
  }
  if (queuedClockOut) {
    queueInspectorItems.push({
      id: `clock-out-${queuedClockOut.id}`,
      kind: "clock",
      title: "Clock out",
      detail: `Saved at ${formatSavedClockTime(queuedClockOut.clockedOutAt)}`,
    });
  }
  if (queuedMileage) {
    queueInspectorItems.push({
      id: `mileage-${queuedMileage.id}`,
      kind: "mileage",
      title: "Payable mileage",
      detail: queuedMileage.noMileage
        ? "No mileage claimed"
        : `${queuedMileage.provisionalMiles.toFixed(1)} provisional mi`,
    });
  }
  queuedRoaming.forEach((item, idx) => {
    queueInspectorItems.push({
      id: `roam-${idx}-${item.id}`,
      kind: "stop",
      title:
        item.kind === "sampling_stop"
          ? `Sampling stop${item.name ? `: ${item.name}` : ""}`
          : item.kind === "mileage_start"
            ? "Drive start"
            : "Drive stop",
      detail: `Saved at ${formatSavedClockTime(new Date(item.queuedAt).toISOString())}`,
    });
  });
  if (queuedRecap) {
    queueInspectorItems.push({
      id: `recap-${queuedRecap.id}`,
      kind: "recap",
      title: photosOnly ? "Photos" : "Event recap",
      detail: `${queuedRecap.files.length} photo${queuedRecap.files.length === 1 ? "" : "s"} · saved ${formatSavedClockTime(queuedRecap.submittedAt)}`,
      error: queuedRecap.rejected?.message ?? null,
      rejected: Boolean(queuedRecap.rejected),
    });
  }

  const handleRetryQueue = () => {
    if (retryingQueue) return;
    setRetryingQueue(true);
    void (async () => {
      try {
        if (queuedClock) await tryFlushPending();
        if (queuedClockOut) await tryFlushClockOut();
        if (queuedMileage) await tryFlushMileage();
        if (queuedRoaming.length > 0) await tryFlushRoaming();
        if (queuedRecap) await tryFlushRecap();
      } finally {
        setRetryingQueue(false);
      }
    })();
  };

  const syncPillNode = (
    <>
      <CheckinSyncPill
        state={syncPill}
        onInspectQueue={() => setQueueDrawerOpen(true)}
      />
      {queueDrawerOpen ? (
        <OfflineQueueDrawer
          open={queueDrawerOpen}
          isOnline={isOnline}
          retrying={retryingQueue || sendingQueuedRecap || busy !== ""}
          items={queueInspectorItems}
          onClose={() => setQueueDrawerOpen(false)}
          onRetryAll={handleRetryQueue}
        />
      ) : null}
    </>
  );

  if (showMileageStep && activePayable) {
    return (
      <>
        {syncPillNode}
        <Suspense fallback={null}>
        <PayableMileageStep
        accent={accent}
        payableMileage={activePayable}
        forceNew={recapAsNew && ctx.mode === "tenant"}
        busy={busy !== ""}
        onBack={() => {
          setShowMileageStep(false);
          if (leftover) setShowRecap(false);
        }}
        onContinue={(miles) => {
          if (miles != null && Number.isFinite(miles)) {
            setConfirmedPayableMiles(miles);
          }
          setShowMileageStep(false);
          setShowRecap(true);
        }}
        onSave={async (body) => {
          const storage =
            activePayable.matchedStorage ??
            activePayable.storageUnits.find(
              (u) =>
                u.market.trim().toLowerCase() ===
                (body.storageMarket || "").trim().toLowerCase(),
            ) ??
            null;
          const queueOffline = () => {
            if (!token) return { claim: null as PayableMileageClaim | null, error: "Session expired." };
            const pending = enqueueMileage({
              code,
              token,
              startedFromStorage: body.startedFromStorage,
              stops: body.stops,
              storageMarket: body.storageMarket,
              forceNew: Boolean(body.forceNew),
              noMileage: Boolean(body.noMileage),
              storage,
            });
            const claim = provisionalClaimFromPending(pending);
            setPayableMileage((prev) =>
              prev ? { ...prev, claim } : { ...activePayable, claim },
            );
            setConfirmedPayableMiles(claim.payableMiles);
            setQueuedMileage(pending);
            setMsg(offlineMileageBanner());
            return { claim };
          };
          try {
            const res = await post("payable-mileage", {
              startedFromStorage: body.startedFromStorage,
              stops: body.stops,
              storageMarket: body.storageMarket,
              forceNew: Boolean(body.forceNew),
              noMileage: Boolean(body.noMileage),
            });
            const data = (await res.json().catch(() => ({}))) as {
              payableMileage?: PayableMileageState;
              claim?: PayableMileageClaim;
              error?: string;
              message?: string;
            };
            if (!res.ok) {
              if (isOfflineClockFailure({ status: res.status })) {
                return queueOffline();
              }
              const error =
                data.message || data.error || "Couldn't save mileage.";
              setMsg(error);
              return { claim: null, error };
            }
            clearPendingMileage(code);
            setQueuedMileage(null);
            if (data.payableMileage) setPayableMileage(data.payableMileage);
            const claim =
              data.claim ?? data.payableMileage?.claim ?? null;
            if (!claim) {
              return {
                claim: null,
                error: "Mileage saved but we couldn't open the recap. Try again.",
              };
            }
            if (Number.isFinite(claim.payableMiles)) {
              setConfirmedPayableMiles(claim.payableMiles);
            }
            return { claim };
          } catch (error) {
            if (isOfflineClockFailure({ error })) {
              return queueOffline();
            }
            const errMsg = "Couldn't save mileage. Check your signal.";
            setMsg(errMsg);
            return { claim: null, error: errMsg };
          }
        }}
      />
        </Suspense>
      </>
    );
  }

  if (showRecap && programSwitching) {
    return (
      <div style={card}>
        <p style={{ ...helperText, margin: 0 }}>Switching your program…</p>
      </div>
    );
  }

  if (showRecap) {
    return (
      <>
        {syncPillNode}
        <Suspense
          fallback={
            <div style={card}>
              <p style={{ ...helperText, margin: 0 }}>
                {photosOnly ? "Opening photos…" : "Opening recap form…"}
              </p>
            </div>
          }
        >
          <LazyRecapForm
            key={`recap-${recapFormKey}-${programEpoch}`}
            onDraftAdopted={() => setRecapFormKey((k) => k + 1)}
            code={code}
            token={token}
            template={ctx.template ?? null}
            coBrands={ctx.coBrands ?? null}
            photoBuckets={ctx.photoBuckets}
            storeIdentity={ctx.storeIdentity ?? null}
            accent={accent}
            brandName={ctx.brand.name || ""}
            eventDate={ctx.event?.date}
            photosOnly={photosOnly}
            forceNew={(recapAsNew || Boolean(ctx.recapOnly && hasRecap)) && ctx.mode === "tenant"}
            serverDraft={
              (recapAsNew || Boolean(ctx.recapOnly && hasRecap)) && ctx.mode === "tenant"
                ? (ctx.session?.additionalRecapDraft ?? null)
                : (ctx.session?.recapDraft ?? null)
            }
            payableMiles={
              confirmedPayableMiles ??
              (recapAsNew ? null : activePayable?.claim?.payableMiles) ??
              null
            }
            onCancel={() => {
              if (leftover) {
                setShowMileageStep(false);
                setShowRecap(false);
                return;
              }
              if (ctx.recapOnly && !hasRecap) {
                // Blocked (a saved recap is still sending): just close the form.
                if (!requestStartAnother()) setShowRecap(false);
              } else setShowRecap(false);
            }}
            onSubmitted={async () => {
              if (!recapAsNew) clearLiveShiftCounter(code, token);
              setShowRecap(false);
              setQueuedRecap(null);
              await onRefresh();
            }}
            onQueued={() => {
              setShowRecap(false);
              setQueuedRecap(readPendingRecap(code));
            }}
          />
        </Suspense>
      </>
    );
  }

  if (leftover) {
    const offerFinish = offerFinishPriorRecap({
      hasRecap,
      clockState: effectiveClock,
      recapOnly: ctx.recapOnly,
      hasUnsubmittedWork: draftWaiting || Boolean(queuedRecap),
    });
    const finishLabel = finishPriorRecapLabel(ctx.event?.date);
    return (
      <div style={card}>
        <div
          style={{
            color: "#44403c",
            fontSize: 12,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            opacity: 1,
          }}
        >
          Today
        </div>
        <button
          type="button"
          style={{
            ...primaryBtn(accent),
            width: "100%",
            flex: "none",
            marginTop: 14,
            minHeight: 56,
            padding: "16px 18px",
            fontSize: 18,
          }}
          disabled={clearing || busy !== ""}
          onClick={() => void clearClockIn()}
        >
          {clearing ? LEFTOVER_PRIMARY_BUSY : newDayPrimaryLabel(today, ctx.recapOnly)}
        </button>
        {offerFinish ? (
          <button
            type="button"
            style={{
              ...secondaryBtn,
              width: "100%",
              flex: "none",
              marginTop: 10,
              minHeight: 40,
              padding: "8px 12px",
              fontSize: 14,
            }}
            disabled={clearing}
            onClick={() => openRecap(false)}
          >
            {photosOnly ? "Add previous shift photos" : finishLabel}
          </button>
        ) : null}
        {!photosOnly ? (
          <>
            <p
              style={{
                color: "#44403c",
                fontSize: 13,
                opacity: 1,
                margin: "16px 0 8px",
                textAlign: "center",
              }}
            >
              {FORGOT_PAST_RECAP_HINT}
            </p>
            <button
              type="button"
              style={{
                ...secondaryBtn,
                width: "100%",
                flex: "none",
                minHeight: 56,
                padding: "14px 16px",
                fontSize: 15,
                fontWeight: 700,
                lineHeight: 1.35,
                background: "#fff",
                whiteSpace: "normal",
              }}
              disabled={clearing || busy !== ""}
              onClick={() => {
                if (blockIfUnsent("try again")) return;
                writePastRecapIntent(code);
                void clearClockIn();
              }}
            >
              {FORGOT_PAST_RECAP_CTA}
            </button>
          </>
        ) : null}
        {msg ? <p style={errText}>{msg}</p> : null}
        {switchNotice}
      </div>
    );
  }

  if (ts && effectiveClock === "clocked_out") {
    const outAt = ctx.session?.clock.clockOutAt ?? queuedClockOut?.clockedOutAt ?? null;
    const hours = workedHours(clockInAt, outAt);
    const tsMetrics = buildShiftReceiptMetrics({
      workedHoursValue: hours,
      clockInAt,
      clockOutAt: outAt,
      timesheetOnly: true,
      snapshot: null,
      isQueuedOffline: Boolean(queuedClock || queuedClockOut),
    });
    const tsDateAndPlace = ctx.event?.date
      ? `${fmtDay(ctx.event.date)}${ctx.event.address ? ` · ${ctx.event.address}` : ""}`
      : undefined;
    const tsPunchLine = clockInAt
      ? `In ${fmtTime(clockInAt)}${outAt ? ` · Out ${fmtTime(outAt)}` : ""}`
      : undefined;
    return (
      <>
        {syncPillNode}
        <div style={{ ...card, textAlign: "center" }}>
          <CheckinDoneCheck />
          <h2 style={{ ...h2, marginBottom: 6 }}>{TIMESHEET_DONE_TITLE}</h2>
          <p style={{ color: "#44403c", fontSize: 14, opacity: 1 }}>
            {queuedClockOut ? offlineClockOutBanner(queuedClockOut.clockedOutAt) : TIMESHEET_DONE_BODY}
          </p>
          <ShiftReceiptCard
            metrics={tsMetrics}
            dateAndPlace={tsDateAndPlace}
            punchLine={tsPunchLine}
          />
          {ctx.mode === "tenant" ? (
            <button
              type="button"
              onClick={() => requestStartAnother()}
              style={{ ...secondaryBtn, marginTop: 18, width: "100%" }}
            >
              Start another shift
            </button>
          ) : null}
          {msg ? <p style={{ ...errText, marginTop: 12 }}>{msg}</p> : null}
          {switchNotice}
        </div>
      </>
    );
  }

  if (hasRecap && clockState !== "clocked_in" && !leftover) {
    const outAt = ctx.session?.clock.clockOutAt ?? queuedClockOut?.clockedOutAt ?? null;
    const hours = workedHours(clockInAt, outAt);
    const receiptSnap = readShiftReceiptSnapshot(code, token);
    const pendingSamples = ownQueuedRecap
      ? computeRecapSamplesCount({
          productSamples: ownQueuedRecap.productSamples,
          totalEngagements: ownQueuedRecap.totalEngagements,
        })
      : null;
    const receiptMetrics = buildShiftReceiptMetrics({
      workedHoursValue: hours,
      clockInAt,
      clockOutAt: outAt,
      recapOnly: Boolean(ctx.recapOnly),
      photosOnly,
      snapshot: receiptSnap,
      pendingRecapFilesCount: ownQueuedRecap ? ownQueuedRecap.files.length : null,
      pendingRecapSamplesCount: pendingSamples,
      isQueuedOffline: hasQueuedWork,
    });
    const receiptDateAndPlace = ctx.event?.date
      ? `${fmtDay(ctx.event.date)}${ctx.event.address ? ` · ${ctx.event.address}` : ""}`
      : undefined;
    const receiptPunchLine = clockInAt
      ? `In ${fmtTime(clockInAt)}${outAt ? ` · Out ${fmtTime(outAt)}` : ""}`
      : undefined;
    return (
      <>
        {syncPillNode}
        <div style={{ ...card, textAlign: "center" }}>
          <CheckinDoneCheck />
          <h2 style={{ ...h2, marginBottom: 6 }}>You're all set</h2>
          <p style={{ color: "#44403c", fontSize: 14, opacity: 1 }}>
            {photosOnly
              ? PHOTOS_ONLY_DONE_BODY
              : `Your recap is in${pending ? " and is pending your lead's confirmation" : ""}. Thanks for the great work!`}
          </p>
          <ShiftReceiptCard
            metrics={receiptMetrics}
            dateAndPlace={receiptDateAndPlace}
            punchLine={receiptPunchLine}
          />
        {/* Standing clock links share one event per place/day. Gloria (Feel
            Free Tampa) was stuck here after a 12-minute morning punch + recap:
            "You're all set" hid Clock in, so the riverwalk shift could not
            start or end. Clock in again on the same event. Recap-only stays
            recap-only. Per-event codes stay done. */}
        {ctx.mode === "tenant" ? (
          photosOnly ? (
            <>
              {!pastDay ? (
                <button
                  onClick={() => clock("in")}
                  disabled={busy !== ""}
                  style={{ ...primaryBtn(accent), marginTop: 18, width: "100%" }}
                >
                  {busy === "in" ? "Clocking in…" : "Clock in"}
                </button>
              ) : null}
              <button
                onClick={() => openRecap(false)}
                style={{ ...secondaryBtn, marginTop: pastDay ? 18 : 10, width: "100%" }}
              >
                Add more photos
              </button>
              <button
                onClick={() => requestStartAnother()}
                style={{ ...secondaryBtn, marginTop: 10, width: "100%" }}
              >
                Start another shift
              </button>
              {msg ? (
                <CodeShakeBox trigger={msg}>
                  <p style={{ ...errText, marginTop: 12 }}>{msg}</p>
                </CodeShakeBox>
              ) : null}
              {switchNotice}
            </>
          ) : (
          <>
            {secondShiftOk ? (
              <div
                style={{
                  marginTop: 18,
                  textAlign: "left",
                  padding: "14px 14px 4px",
                  borderRadius: 12,
                  border: "1px solid rgba(0,0,0,0.12)",
                  background: "rgba(0,0,0,0.02)",
                }}
              >
                <p style={{ fontSize: 15, fontWeight: 700, margin: "0 0 4px" }}>
                  {SECOND_SHIFT_PROMPT}
                </p>
                <p style={{ color: "#44403c", fontSize: 13, opacity: 1, margin: "0 0 12px" }}>
                  {SECOND_SHIFT_HINT}
                </p>
                {!ctx.recapOnly ? (
                  <button
                    onClick={() => {
                      // Drop any stale offline queue before starting shift 2.
                      clearPendingClock(code);
                      setQueuedClock(null);
                      void clock("in");
                    }}
                    disabled={busy !== ""}
                    style={{ ...primaryBtn(accent), width: "100%", marginBottom: 8 }}
                  >
                    {busy === "in" ? "Clocking in…" : "Yes — start second shift"}
                  </button>
                ) : null}
                <button
                  onClick={() => openRecap(true)}
                  style={{
                    ...(ctx.recapOnly ? primaryBtn(accent) : secondaryBtn),
                    width: "100%",
                    marginBottom: 8,
                  }}
                >
                  {ctx.recapOnly
                    ? `Yes — file ${SECOND_SHIFT_LABEL.toLowerCase()} recap`
                    : `File ${SECOND_SHIFT_LABEL.toLowerCase()} recap`}
                </button>
              </div>
            ) : (
              <>
                {!ctx.recapOnly && !pastDay ? (
                  <button
                    onClick={() => clock("in")}
                    disabled={busy !== ""}
                    style={{ ...primaryBtn(accent), marginTop: 18, width: "100%" }}
                  >
                    {busy === "in" ? "Clocking in…" : "Clock in"}
                  </button>
                ) : null}
                <button
                  onClick={() => openRecap(true)}
                  style={{
                    ...(ctx.recapOnly || pastDay ? primaryBtn(accent) : secondaryBtn),
                    marginTop: ctx.recapOnly || pastDay ? 18 : 10,
                    width: "100%",
                  }}
                >
                  {ctx.recapOnly ? "File another recap" : "File another recap (same store)"}
                </button>
              </>
            )}
            <button
              onClick={() => requestStartAnother()}
              style={{ ...secondaryBtn, marginTop: 10, width: "100%" }}
            >
              {ctx.recapOnly
                ? "File for another store / date"
                : secondShiftOk
                  ? "Different market? Start over"
                  : "Check in at a different store"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (blockIfUnsent()) return;
                writePastRecapIntent(code);
                onStartAnother();
              }}
              style={{
                ...secondaryBtn,
                marginTop: 10,
                width: "100%",
                minHeight: 56,
                padding: "14px 16px",
                fontSize: 15,
                fontWeight: 700,
                lineHeight: 1.35,
                background: "#fff",
                whiteSpace: "normal",
              }}
            >
              {FORGOT_PAST_RECAP_CTA}
            </button>
            {msg ? (
              <CodeShakeBox trigger={msg}>
                <p style={{ ...errText, marginTop: 12 }}>{msg}</p>
              </CodeShakeBox>
            ) : null}
            {switchNotice}
          </>
          )
        ) : null}
        </div>
      </>
    );
  }

  const swipeAccent = safeButtonAccent(accent);
  const swipeInk = inkOnAccent(swipeAccent);

  const renderShiftActions = (compact: boolean) => {
    const fit = (base: CSSProperties): CSSProperties =>
      compact
        ? { ...base, flex: 1, minHeight: 44, padding: "10px 12px", fontSize: 14 }
        : base;
    if (ts) {
      return (
        <>
          {effectiveClock === "not_started" && !pastDay ? (
            compact ? (
              <ActionMorphButton
                style={fit(primaryBtn(accent))}
                disabled={busy !== ""}
                onClick={() => clock("in")}
                phase={inPhase}
                pendingLabel="Clocking in…"
                successLabel="Clocked in"
              >
                Clock in
              </ActionMorphButton>
            ) : (
              <SwipeToConfirm
                label="Clock in"
                busyLabel="Clocking in…"
                doneLabel="Clocked in"
                accent={swipeAccent}
                textColor={swipeInk}
                busy={busy === "in"}
                done={inPhase === "success"}
                disabled={busy !== ""}
                onConfirm={() => clock("in")}
              />
            )
          ) : null}
          {effectiveClock === "clocked_in" ? (
            compact ? (
              <button style={fit(primaryBtn(accent))} disabled={busy !== ""} onClick={() => clock("out")}>
                {busy === "out" ? "Clocking out…" : "Clock out"}
              </button>
            ) : (
              <SwipeToConfirm
                label="Clock out"
                busyLabel="Clocking out…"
                doneLabel="Clocked out"
                accent={swipeAccent}
                textColor={swipeInk}
                busy={busy === "out"}
                disabled={busy !== ""}
                onConfirm={() => clock("out")}
              />
            )
          ) : null}
        </>
      );
    }
    if (photosOnly) {
      return (
        <>
          {effectiveClock === "not_started" && !leftover && pastDay ? (
            <button style={fit(primaryBtn(accent))} onClick={() => openRecap(false)}>
              Add photos
            </button>
          ) : null}
          {effectiveClock === "not_started" && !leftover && !pastDay ? (
            compact ? (
              <ActionMorphButton
                style={fit(primaryBtn(accent))}
                disabled={busy !== ""}
                onClick={() => clock("in")}
                phase={inPhase}
                pendingLabel="Clocking in…"
                successLabel="Clocked in"
              >
                Clock in
              </ActionMorphButton>
            ) : (
              <SwipeToConfirm
                label="Clock in"
                busyLabel="Clocking in…"
                doneLabel="Clocked in"
                accent={swipeAccent}
                textColor={swipeInk}
                busy={busy === "in"}
                done={inPhase === "success"}
                disabled={busy !== ""}
                onConfirm={() => clock("in")}
              />
            )
          ) : null}
          {effectiveClock === "clocked_in" && !hasRecap ? (
            <>
              <button style={fit(primaryBtn(accent))} onClick={() => openRecap(false)}>
                {ownQueuedRecap ? "Edit saved photos" : "Add photos"}
              </button>
              <button style={fit(secondaryBtn)} disabled={busy !== ""} onClick={() => clock("out")}>
                {busy === "out" ? "Clocking out…" : "Clock out"}
              </button>
            </>
          ) : null}
          {effectiveClock === "clocked_in" && hasRecap ? (
            <>
              {compact ? (
                <button style={fit(primaryBtn(accent))} disabled={busy !== ""} onClick={() => clock("out")}>
                  {busy === "out" ? "Clocking out…" : "Clock out"}
                </button>
              ) : (
                <SwipeToConfirm
                  label="Clock out"
                  busyLabel="Clocking out…"
                  doneLabel="Clocked out"
                  accent={swipeAccent}
                  textColor={swipeInk}
                  busy={busy === "out"}
                  disabled={busy !== ""}
                  onConfirm={() => clock("out")}
                />
              )}
              <button style={fit(secondaryBtn)} onClick={() => openRecap(false)}>
                Add more photos
              </button>
            </>
          ) : null}
          {effectiveClock === "clocked_out" && !hasRecap ? (
            <>
              <button style={fit(primaryBtn(accent))} onClick={() => openRecap(false)}>
                Add photos
              </button>
              {ctx.mode === "tenant" && !leftover && !pastDay ? (
                <button style={fit(secondaryBtn)} disabled={busy !== ""} onClick={() => clock("in")}>
                  {busy === "in" ? "Clocking in…" : "Clock in"}
                </button>
              ) : null}
            </>
          ) : null}
        </>
      );
    }
    return (
      <>
          {effectiveClock === "not_started" && !leftover && pastDay ? (
            <button style={fit(primaryBtn(accent))} onClick={() => openRecap(false)}>
              {ownQueuedRecap
                ? "Edit saved recap"
                : draftWaiting
                  ? "Continue your recap"
                  : "File recap"}
            </button>
          ) : null}
          {effectiveClock === "not_started" && !leftover && !pastDay ? (
            compact ? (
              <ActionMorphButton
                style={fit(primaryBtn(accent))}
                disabled={busy !== ""}
                onClick={() => clock("in")}
                phase={inPhase}
                pendingLabel="Clocking in…"
                successLabel="Clocked in"
              >
                Clock in
              </ActionMorphButton>
            ) : (
              <SwipeToConfirm
                label="Clock in"
                busyLabel="Clocking in…"
                doneLabel="Clocked in"
                accent={swipeAccent}
                textColor={swipeInk}
                busy={busy === "in"}
                done={inPhase === "success"}
                disabled={busy !== ""}
                onConfirm={() => clock("in")}
              />
            )
          ) : null}

          {/* Recap first — that's the intended order, so it stays the primary
              button. But clock out is ALWAYS reachable. BAs reported being
              unable to "sign out": their recap wouldn't submit (photos), and
              clock out only appeared after a recap existed, so a failed upload
              silently kept them on the clock with no way to end the shift.
              Never gate ending a shift on another action succeeding. */}
          {effectiveClock === "clocked_in" && !hasRecap ? (
            <>
              <button style={fit(primaryBtn(accent))} onClick={() => openRecap(false)}>
                {ownQueuedRecap
                  ? "Edit saved recap"
                  : draftWaiting
                    ? "Continue your recap"
                    : "File recap"}
              </button>
              <button style={fit(secondaryBtn)} disabled={busy !== ""} onClick={() => clock("out")}>
                {busy === "out" ? "Clocking out…" : "Clock out"}
              </button>
            </>
          ) : null}

          {effectiveClock === "clocked_in" && hasRecap ? (
            <>
              {compact ? (
                <button style={fit(primaryBtn(accent))} disabled={busy !== ""} onClick={() => clock("out")}>
                  {busy === "out" ? "Clocking out…" : "Clock out"}
                </button>
              ) : (
                <SwipeToConfirm
                  label="Clock out"
                  busyLabel="Clocking out…"
                  doneLabel="Clocked out"
                  accent={swipeAccent}
                  textColor={swipeInk}
                  busy={busy === "out"}
                  disabled={busy !== ""}
                  onConfirm={() => clock("out")}
                />
              )}
              <button style={fit(secondaryBtn)} onClick={() => openRecap(false)}>
                Edit recap
              </button>
              {secondShiftOk ? (
                <button style={fit(secondaryBtn)} onClick={() => openRecap(true)}>
                  File {SECOND_SHIFT_LABEL.toLowerCase()}
                </button>
              ) : ctx.mode === "tenant" ? (
                <button style={fit(secondaryBtn)} onClick={() => openRecap(true)}>
                  File another
                </button>
              ) : null}
            </>
          ) : null}

          {/* Clocked out with no recap — an older shift, or the auto-clock-out
              cron closed them. Still let them file it, but this must NOT be
              the only way out: a BA whose last shift ended without a recap
              would otherwise be trapped on that dead event forever, unable to
              start today's. Hence the escape hatch below. */}
          {effectiveClock === "clocked_out" && !hasRecap ? (
            <>
              {ctx.mode === "tenant" && !ctx.recapOnly && !leftover && !pastDay ? (
                <button style={fit(primaryBtn(accent))} disabled={busy !== ""} onClick={() => clock("in")}>
                  {busy === "in" ? "Clocking in…" : "Clock in"}
                </button>
              ) : null}
              <button style={fit(secondaryBtn)} onClick={() => openRecap(false)}>
                {draftWaiting ? "Continue your recap" : "File recap"}
              </button>
            </>
          ) : null}
      </>
    );
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 12,
        paddingBottom: shiftActionsAway
          ? "calc(72px + env(safe-area-inset-bottom, 0px))"
          : 0,
      }}
    >
      {syncPillNode}
      <div style={card}>
        {effectiveClock === "clocked_in" && clockInAt ? (
          <div>
            <div
              style={{
                color: "#44403c",
                fontSize: 12,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                textAlign: "center",
                opacity: 1,
              }}
            >
              Time clock
            </div>
            <ShiftElapsedBadge
              clockInAt={clockInAt}
              variant="hero"
              queued={Boolean(queuedClock)}
            />
            <dl style={{ margin: "12px 0 0", padding: 0 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: "8px 0",
                  fontSize: 13,
                }}
              >
                <dt style={{ color: "#57534e", fontWeight: 500 }}>Since</dt>
                <dd
                  style={{
                    margin: 0,
                    color: "#1c1917",
                    fontWeight: 600,
                    fontVariantNumeric: "tabular-nums",
                    textAlign: "right",
                  }}
                >
                  {fmtTime(clockInAt)}
                </dd>
              </div>
              {ctx.event?.address || ctx.event?.date ? (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "8px 0",
                    borderTop: "1px solid rgba(28, 25, 23, 0.08)",
                    fontSize: 13,
                  }}
                >
                  <dt style={{ color: "#57534e", fontWeight: 500 }}>Where</dt>
                  <dd style={{ margin: 0, color: "#1c1917", fontWeight: 500, textAlign: "right" }}>
                    {ctx.event?.date ? fmtDay(ctx.event.date) : null}
                    {ctx.event?.date && ctx.event?.address ? " · " : null}
                    {ctx.event?.address ? (
                      <MapAddressLink address={ctx.event.address} />
                    ) : null}
                  </dd>
                </div>
              ) : null}
            </dl>
            <div
              style={{
                color: "#44403c",
                fontSize: 13,
                marginTop: 8,
                paddingTop: 8,
                borderTop: "1px solid rgba(28, 25, 23, 0.08)",
                textAlign: "center",
              }}
            >
              {queuedClock
                ? "Saved on this phone. It will send when you're back online."
                : ts
                  ? TIMESHEET_CLOCKED_IN_HINT
                  : photosOnly
                    ? hasRecap
                      ? PHOTOS_ONLY_SAVED_CLOCKED_IN_HINT
                      : PHOTOS_ONLY_CLOCKED_IN_HINT
                    : hasRecap
                      ? "Your hours are running. Clock out when you finish."
                      : "Your hours are running. Your recap is still open."}
            </div>
          </div>
        ) : (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div>
            <div style={{ color: "#44403c", fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase", opacity: 1 }}>
              Time clock
            </div>
            {/* The one line an ambassador must never misread: whether the
                clock-in was saved, and at what time. */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 8,
                marginTop: 2,
              }}
            >
              <div
                style={{
                  fontSize: 18,
                  fontWeight: 700,
                  color:
                    effectiveClock === "not_started" && !pastDay ? "#a8340f" : "#1c1917",
                }}
              >
                {effectiveClock === "clocked_in"
                  ? "Clocked in"
                  : effectiveClock === "clocked_out"
                    ? "Clocked out"
                    : pastDay
                      ? "Not started"
                      : "You are not clocked in yet"}
              </div>
            </div>
            {effectiveClock === "clocked_in" ? (
              <div style={{ color: "#44403c", fontSize: 13, marginTop: 2 }}>
                {queuedClock
                  ? "Saved on this phone. It will send when you're back online."
                  : ts
                    ? TIMESHEET_CLOCKED_IN_HINT
                    : photosOnly
                      ? hasRecap
                        ? PHOTOS_ONLY_SAVED_CLOCKED_IN_HINT
                        : PHOTOS_ONLY_CLOCKED_IN_HINT
                      : hasRecap
                      ? "Your hours are running. Clock out when you finish."
                      : "Your hours are running. Your recap is still open."}
              </div>
            ) : null}
            {effectiveClock === "not_started" && !pastDay ? (
              <div style={{ color: "#44403c", fontSize: 13, marginTop: 2 }}>
                Tap Clock in when you arrive. Your hours start then.
              </div>
            ) : null}
            {ctx.event?.date || ctx.event?.address ? (
              <div style={{ color: "#44403c", fontSize: 12, opacity: 1, marginTop: 2 }}>
                {ctx.event?.date ? fmtDay(ctx.event.date) : null}
                {ctx.event?.date && ctx.event?.address ? " · " : null}
                {ctx.event?.address ? (
                  <MapAddressLink address={ctx.event.address} />
                ) : null}
              </div>
            ) : null}
            {clockInAt && effectiveClock !== "clocked_in" ? (
              <div style={{ color: "#44403c", fontSize: 12, opacity: 1, marginTop: 2 }}>
                In {fmtTime(clockInAt)}
                {ctx.session?.clock.clockOutAt ? ` · Out ${fmtTime(ctx.session.clock.clockOutAt)}` : ""}
                {queuedClock ? " · saved on this device" : ""}
                {queuedClockOut && !ctx.session?.clock.clockOutAt
                  ? ` · Out ${fmtTime(queuedClockOut.clockedOutAt)} saved on this device`
                  : ""}
              </div>
            ) : null}
          </div>
          {effectiveClock === "clocked_in" ? (
            <span
              style={{
                flexShrink: 0,
                padding: "4px 10px",
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 700,
                background: safeButtonAccent(accent),
                color: inkOnAccent(safeButtonAccent(accent)),
              }}
            >
              On the clock
            </span>
          ) : null}
        </div>
        )}
        {clockState === "clocked_in" &&
        (ctx.event?.storeManagerName || ctx.event?.storeManagerPhone) ? (
          <div
            style={{
              marginTop: 14,
              paddingTop: 12,
              borderTop: "1px solid rgba(28, 25, 23, 0.08)",
            }}
          >
            <div
              style={{
                fontSize: 11,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "#78716c",
              }}
            >
              Ask for
            </div>
            {ctx.event.storeManagerName ? (
              <div style={{ fontSize: 15, fontWeight: 600, marginTop: 3, color: "#1c1917" }}>
                {ctx.event.storeManagerName}
              </div>
            ) : null}
            {ctx.event.storeManagerPhone ? (
              <a
                href={telHref(ctx.event.storeManagerPhone)}
                style={{
                  display: "inline-block",
                  marginTop: 2,
                  fontSize: 14,
                  fontWeight: 600,
                  color: inkAccentOnLight(accent),
                  textDecoration: "underline",
                }}
              >
                {ctx.event.storeManagerPhone}
              </a>
            ) : null}
          </div>
        ) : null}
        {/* ONE action at a time, in order: clock in → file recap → clock out.
            Clock-out is deliberately withheld until the recap is in. A BA who
            can clock out first files the recap from the car, or not at all —
            gating it keeps the write-up happening on site while the shift is
            still fresh, and makes the clock reflect the real end of work.
            Nobody can get stranded on the clock: the auto-clock-out cron
            closes anything left open. */}
        <div ref={shiftActionsRef} style={{ display: "flex", gap: 10, marginTop: 14 }}>
          {renderShiftActions(false)}
        </div>
        {gpsDenied ? (
          <div
            role="status"
            style={{
              marginTop: 12,
              padding: "10px 12px",
              borderRadius: 12,
              background: "rgba(239, 90, 42, 0.08)",
              border: "1px solid rgba(239, 90, 42, 0.3)",
              color: "#9a3412",
              fontSize: 13,
              lineHeight: 1.45,
            }}
          >
            <div>
              Location was blocked, so your punch saved without GPS. Allow
              location for this site so your shift verifies cleanly.
            </div>
            <button
              type="button"
              onClick={() => setShowLocationGuide(true)}
              style={{
                marginTop: 8,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                minHeight: 44,
                background: "#ffffff",
                border: "1px solid rgba(154, 52, 18, 0.38)",
                color: "#9a3412",
                borderRadius: 10,
                padding: "10px 14px",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              How to allow location →
            </button>
          </div>
        ) : null}
        {lostPunch ? (
          <div
            role="alert"
            style={{
              marginTop: 12,
              padding: "10px 12px",
              borderRadius: 10,
              border: "1px solid #b91c1c",
              background: "#fef2f2",
              color: "#7f1d1d",
              fontSize: 14,
              lineHeight: 1.4,
            }}
          >
            <strong>
              Your {formatSavedClockTime(lostPunch.at) || "saved"} clock-
              {lostPunch.kind === "in" ? "in" : "out"} didn't save.
            </strong>{" "}
            It was held while you had no service and couldn't be recorded
            afterwards. Tell your lead the time so your hours can be fixed.
            <div style={{ marginTop: 8 }}>
              <button
                type="button"
                onClick={() => {
                  clearLostPunch(code);
                  setLostPunch(null);
                }}
                style={{
                  background: "transparent",
                  border: "1px solid #b91c1c",
                  color: "#7f1d1d",
                  borderRadius: 8,
                  padding: "6px 10px",
                  fontSize: 13,
                }}
              >
                Got it
              </button>
            </div>
          </div>
        ) : null}
        {queuedClock ? (
          <p style={{ ...errText, color: "#92400e" }}>
            {offlineClockBanner(queuedClock.clockedInAt)}
          </p>
        ) : null}
        {queuedClockOut ? (
          <p style={{ ...errText, color: "#92400e" }}>
            {offlineClockOutBanner(queuedClockOut.clockedOutAt)}
          </p>
        ) : null}
        {queuedMileage ? (
          <p style={{ ...errText, color: "#92400e" }}>
            {offlineMileageBanner()}
          </p>
        ) : null}
        {queuedRecap && !queuedRecap.rejected ? (
          <div style={{ ...errText, color: "#92400e" }} role="status">
            {offlineRecapBanner(queuedRecap.submittedAt)}
            <ShiftReceiptCard
              metrics={buildShiftReceiptMetrics({
                workedHoursValue: workedHours(
                  clockInAt,
                  ctx.session?.clock.clockOutAt ?? queuedClockOut?.clockedOutAt ?? null,
                ),
                clockInAt,
                clockOutAt:
                  ctx.session?.clock.clockOutAt ?? queuedClockOut?.clockedOutAt ?? null,
                recapOnly: Boolean(ctx.recapOnly),
                photosOnly,
                snapshot: readShiftReceiptSnapshot(code, token),
                pendingRecapFilesCount: queuedRecap.files.length,
                pendingRecapSamplesCount: computeRecapSamplesCount({
                  productSamples: queuedRecap.productSamples,
                  totalEngagements: queuedRecap.totalEngagements,
                }),
                isQueuedOffline: true,
              })}
            />
            <div style={{ marginTop: 8 }}>
              <button
                type="button"
                disabled={sendingQueuedRecap}
                onClick={() => {
                  setSendingQueuedRecap(true);
                  void tryFlushRecap().finally(() => setSendingQueuedRecap(false));
                }}
                style={{
                  background: "transparent",
                  border: "1px solid #92400e",
                  color: "#92400e",
                  borderRadius: 8,
                  padding: "6px 10px",
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                {sendingQueuedRecap ? "Sending…" : "Send now"}
              </button>
            </div>
          </div>
        ) : null}
        {partialPhotoWarning ? (
          <div
            role="alert"
            style={{
              marginTop: 12,
              padding: "10px 12px",
              borderRadius: 10,
              border: "1px solid #b45309",
              background: "#fffbeb",
              color: "#78350f",
              fontSize: 14,
              lineHeight: 1.4,
            }}
          >
            <strong>Some photos didn&apos;t upload.</strong>{" "}
            {partialPhotoWarningBanner(partialPhotoWarning)}
            <div style={{ marginTop: 8 }}>
              <button
                type="button"
                onClick={() => {
                  clearPartialPhotoWarning(code);
                  setPartialPhotoWarning(null);
                }}
                style={{
                  background: "transparent",
                  border: "1px solid #b45309",
                  color: "#78350f",
                  borderRadius: 8,
                  padding: "6px 10px",
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                Got it
              </button>
            </div>
          </div>
        ) : null}
        {queuedRecap?.rejected ? (
          <div
            role="alert"
            style={{
              marginTop: 12,
              padding: "10px 12px",
              borderRadius: 10,
              border: "1px solid #b91c1c",
              background: "#fef2f2",
              color: "#7f1d1d",
              fontSize: 14,
              lineHeight: 1.4,
            }}
          >
            {rejectedRecapBanner(queuedRecap.rejected)}
            <div style={{ marginTop: 8 }}>
              <button
                type="button"
                onClick={() => {
                  // Lifts the hold; the fresh row re-runs the flush effect.
                  setQueuedRecap(clearRecapRejection(code));
                }}
                style={{
                  background: "transparent",
                  border: "1px solid #b91c1c",
                  color: "#7f1d1d",
                  borderRadius: 8,
                  padding: "6px 10px",
                  fontSize: 13,
                }}
              >
                Try again
              </button>
            </div>
          </div>
        ) : null}
        {msg && !queuedClock && !queuedClockOut && !queuedMileage && !queuedRecap ? (
          <p style={errText}>{msg}</p>
        ) : null}
      </div>

      {/* Running late / Need backup action card wired into Ignite ops rescue cascade */}
      {!photosOnly && !leftover && !hasRecap && !ctx.recapOnly && effectiveClock !== "clocked_out" ? (
        <Suspense fallback={null}>
          <ShiftStatusActionCard
            apiBase={apiOrigin()}
            code={code}
            token={token}
            accent={accent}
          />
        </Suspense>
      ) : null}

      {/* Offline live SKU tap counter + verbatim consumer quote scratchpad while on the clock */}
      {!ts && !photosOnly && !leftover && effectiveClock === "clocked_in" && !hasRecap ? (
        <Suspense fallback={null}>
          <LiveShiftCounterCard
            code={code}
            token={token}
            template={ctx.template ?? null}
            accent={accent}
            onActivityChange={() => setDraftWaiting(computeDraftWaiting())}
          />
        </Suspense>
      ) : null}

      {/* Another gig — directly under the Time Clock card (not at the bottom of
          the page, where BAs never found it) but outside it, so it cannot
          be mistaken for an action on this shift. Same start-another flow as
          before; Clock in / File recap above stay with the current shift. */}
      {effectiveClock === "clocked_out" && !hasRecap && ctx.mode === "tenant" && !leftover ? (
        photosOnly ? (
          <div>
            <button
              style={{
                ...secondaryBtn,
                width: "100%",
                flex: "none",
                minHeight: 56,
                padding: "16px 18px",
                fontSize: 16,
                fontWeight: 700,
                background: "#fff",
              }}
              onClick={() => requestStartAnother()}
            >
              Start another shift
            </button>
          </div>
        ) : (
          <div>
            <p style={{ color: "#44403c", fontSize: 13, opacity: 1, margin: "0 0 8px", textAlign: "center" }}>
              {CHECK_IN_ANOTHER_GIG_HINT}
            </p>
            <button
              style={{
                ...secondaryBtn,
                width: "100%",
                flex: "none",
                minHeight: 56,
                padding: "16px 18px",
                fontSize: 16,
                fontWeight: 700,
                background: "#fff",
              }}
              onClick={() => requestStartAnother()}
            >
              {CHECK_IN_SOMEWHERE_ELSE}
            </button>
          </div>
        )
      ) : null}

      {/* "What's in this?" at the table: answers from the brand's own notes. */}
      {!leftover && !ts && !photosOnly ? (
        <Suspense fallback={null}>
          <ProductQuestionsBox
            origin={apiOrigin()}
            code={code}
            session={token}
            brandName={ctx.brand.name || ""}
            state={ctx.productQa}
            recapOnly={ctx.recapOnly}
            accent={accent}
            fetchImpl={timedFetch}
          />
        </Suspense>
      ) : null}

      {/* The BA's own recent shifts: hours + review / approved / paid. */}
      {!photosOnly ? (
        <Suspense fallback={null}>
          <MyShiftsCard code={code} token={token} />
        </Suspense>
      ) : null}

      {switchNotice}


      {/* Same-day wrong store / new shift. A new calendar day uses the gate
          above instead of this link. */}
      {ctx.mode === "tenant" && !leftover && (clockState === "clocked_in" || clockState === "not_started") ? (
        <button
          onClick={() => requestStartAnother()}
          style={{
            background: "none",
            border: "none",
            padding: "8px 4px",
            fontSize: 15,
            fontWeight: 700,
            lineHeight: 1.35,
            // Dark ink, not the brand accent: a light accent (Long Drink's
            // lime) on the cream page made this link close to invisible.
            color: "#1c1917",
            textDecoration: "underline",
            textUnderlineOffset: 3,
            cursor: "pointer",
            alignSelf: "center",
            textAlign: "center",
            maxWidth: "100%",
          }}
        >
          {START_OVER_LINK}
        </button>
      ) : null}

      {/* Where they sampled. Roaming / market crews only (Feel Free). Torch
          stays on the store they clocked into — no second stop card. */}
      {showStopCard ? (
        <div style={card}>
          <p style={{ fontSize: 14, fontWeight: 600, margin: 0 }}>
            Log your stop
          </p>
          <p style={{ color: "#44403c", fontSize: 12, opacity: 1, margin: "4px 0 10px" }}>
            Where are you sampling? Tap this at each spot. We grab the
            location for you — the name is just so you recognise it later.
          </p>
          <label htmlFor="checkin-stop-name" style={label}>
            Spot name (optional)
          </label>
          <input
            id="checkin-stop-name"
            style={{ ...input, marginTop: 0 }}
            placeholder="e.g. Whole Foods patio"
            value={stopName}
            onChange={(e) => setStopName(e.target.value)}
          />
          <button
            style={{
              ...secondaryBtn,
              width: "100%",
              margin: "8px 0 0",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
            disabled={stopBusy}
            onClick={logStop}
          >
            <MapPin size={15} strokeWidth={1.85} aria-hidden />
            <span>{stopBusy ? "Logging…" : "Log this stop"}</span>
          </button>

          {stops.length > 0 || effectiveRoaming.pendingStops.length > 0 ? (
            <div style={{ marginTop: 12 }}>
              <p className="mono" style={{ fontSize: 11, opacity: 0.5, margin: "0 0 6px", letterSpacing: "0.1em" }}>
                {stops.length + effectiveRoaming.pendingStops.length} STOP{stops.length + effectiveRoaming.pendingStops.length === 1 ? "" : "S"} TODAY
              </p>
              {stops.map((st, i) => (
                <div
                  key={st.uuid}
                  style={{
                    display: "flex",
                    gap: 8,
                    fontSize: 13,
                    padding: "6px 0",
                    borderTop: i === 0 ? "none" : "1px solid rgba(0,0,0,0.06)",
                  }}
                >
                  <span style={{ opacity: 0.45, minWidth: 18 }}>{i + 1}.</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    {st.name || (st.address ? <MapAddressLink address={st.address} /> : "Logged stop")}
                    {st.name && st.address ? (
                      <span style={{ display: "block", fontSize: 11, opacity: 0.7 }}>
                        <MapAddressLink address={st.address} />
                      </span>
                    ) : null}
                  </span>
                  <span style={{ opacity: 0.55, whiteSpace: "nowrap" }}>
                    {fmtTime(st.recordedAt)}
                  </span>
                </div>
              ))}
              {effectiveRoaming.pendingStops.map((st, idx) => (
                <div
                  key={st.id}
                  style={{
                    display: "flex",
                    gap: 8,
                    fontSize: 13,
                    padding: "6px 0",
                    borderTop:
                      stops.length === 0 && idx === 0
                        ? "none"
                        : "1px solid rgba(0,0,0,0.06)",
                  }}
                >
                  <span style={{ opacity: 0.45, minWidth: 18 }}>
                    {stops.length + idx + 1}.
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    {st.name || "Saved offline stop"}
                  </span>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: "#9a3412",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Pending sync
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Mileage — only for gigs with track_mileage on, and only once the BA
          is actually on the clock (no logging drives before a shift). */}
      {mileage?.enabled && effectiveClock === "clocked_in" ? (
        <div style={card}>
          <div className="row" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>
              {effectiveRoaming.driveActive ? "Drive in progress" : "Driving for this event?"}
            </span>
            <button
              style={effectiveRoaming.driveActive ? secondaryBtn : primaryBtn(accent)}
              disabled={driveBusy}
              onClick={() => drive(effectiveRoaming.driveActive ? "stop" : "start")}
            >
              {driveBusy
                ? "One sec…"
                : effectiveRoaming.driveActive
                  ? "Stop drive"
                  : "Start drive"}
            </button>
          </div>
          {effectiveRoaming.pendingDriveCount > 0 ? (
            <p style={{ fontSize: 12, fontWeight: 600, color: "#9a3412", margin: "8px 0 0" }}>
              {effectiveRoaming.pendingDriveCount} drive update
              {effectiveRoaming.pendingDriveCount === 1 ? "" : "s"} saved offline — will sync automatically.
            </p>
          ) : null}

          {mileage.legs.length > 0 ? (
            <p style={{ fontSize: 13, marginTop: 10 }}>
              {mileage.legs.length} trip{mileage.legs.length === 1 ? "" : "s"} ·{" "}
              <strong>{mileage.totalMiles} mi</strong>
              {mileage.totalAmount > 0 ? (
                <> · <strong>${mileage.totalAmount.toFixed(2)}</strong></>
              ) : null}
            </p>
          ) : null}

          <p style={{ color: "#44403c", fontSize: 12, opacity: 1, marginTop: 8 }}>
            {effectiveRoaming.driveActive
              ? "Tap Stop when you park. We measure the driving distance between where you started and where you stopped."
              : "Tap Start before you pull away, Stop when you park. Log each leg separately."}
          </p>
        </div>
      ) : null}

      {effectiveClock === "not_started" ? (
        <p style={{ color: "#44403c", fontSize: 13, opacity: 1, textAlign: "center" }}>
          {pastDay ? PAST_DAY_NO_CLOCK : "Clock in when you arrive to start your shift."}
        </p>
      ) : null}
      {effectiveClock === "clocked_in" && !hasRecap && !ts ? (
        <p style={{ color: "#44403c", fontSize: 13, opacity: 1, textAlign: "center" }}>
          {photosOnly
            ? "Add your shift photos before or right after clocking out."
            : draftWaiting
              ? "Next: continue your recap. Answers stay on this phone — reopen this check-in link if you leave."
              : "Next: file your recap while you're still on site. If it won't go through, clock out anyway — you can come back and file it after."}
        </p>
      ) : null}
      {effectiveClock === "clocked_in" && hasRecap ? (
        <p style={{ color: "#44403c", fontSize: 13, opacity: 1, textAlign: "center" }}>
          Next: clock out to finish your shift.
        </p>
      ) : null}
      {shiftActionsAway ? (
        <div
          style={{
            position: "fixed",
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 20,
            display: "flex",
            justifyContent: "center",
            pointerEvents: "none",
            padding: "10px 20px calc(10px + env(safe-area-inset-bottom, 0px))",
            background: "linear-gradient(180deg, rgba(250,247,241,0), #faf7f1 36%)",
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 560,
              display: "flex",
              gap: 8,
              pointerEvents: "auto",
            }}
          >
            {renderShiftActions(true)}
          </div>
        </div>
      ) : null}
      {geofencePrompt ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="spark-geofence-confirm-title"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 60,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            background: "rgba(15, 19, 16, 0.56)",
            backdropFilter: "blur(3px)",
          }}
          onClick={() => {
            if (busy !== "in") setGeofencePrompt(null);
          }}
        >
          <div
            className="spark-card"
            style={{
              width: "100%",
              maxWidth: 420,
              borderRadius: 20,
              padding: "22px 20px",
              background: "var(--spark-surface, #ffffff)",
              border: "1px solid var(--spark-border, #dcddd5)",
              color: "var(--spark-text, #14160f)",
              boxShadow: "0 20px 44px rgba(15, 19, 16, 0.24)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginBottom: 8,
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 30,
                  height: 30,
                  borderRadius: 999,
                  background: "var(--spark-warn-bg)",
                  color: "var(--spark-warn-badge-ink)",
                  border: "1px solid var(--spark-warn-border)",
                  flexShrink: 0,
                }}
                aria-hidden="true"
              >
                <MapPin size={15} strokeWidth={2} />
              </span>
              <span
                className="mono"
                style={{
                  fontSize: 10,
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                  color: "var(--spark-warn-badge-ink)",
                  fontWeight: 700,
                }}
              >
                Location check
              </span>
            </div>
            <h3
              id="spark-geofence-confirm-title"
              style={{
                margin: "0 0 8px",
                fontSize: 18,
                fontWeight: 700,
                color: "var(--spark-text, #14160f)",
              }}
            >
              Confirm your location
            </h3>
            <p
              style={{
                margin: "0 0 18px",
                fontSize: 14,
                lineHeight: 1.5,
                color: "var(--spark-text-secondary, #44403c)",
              }}
            >
              {geofencePrompt.message}
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <button
                type="button"
                disabled={busy === "in"}
                onClick={() =>
                  void clock("in", {
                    confirmFar: true,
                    overrideCoords: geofencePrompt.coords,
                    tappedAt: geofencePrompt.tappedAt,
                  })
                }
                style={{
                  ...primaryBtn(accent),
                  width: "100%",
                  minHeight: 46,
                  opacity: busy === "in" ? 0.65 : 1,
                }}
              >
                {busy === "in" ? "Clocking in…" : "Confirm & Clock In Anyway"}
              </button>
              <button
                type="button"
                disabled={busy === "in"}
                onClick={() => setGeofencePrompt(null)}
                style={{
                  ...secondaryBtn,
                  width: "100%",
                  minHeight: 44,
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <LocationPermissionModal
        open={showLocationGuide}
        onClose={() => setShowLocationGuide(false)}
        accentColor={accent}
        contextNote="Your punch still saves without GPS — follow the steps below to turn location back on for this site."
        onGranted={({ lat, lng }) => {
          setGpsDenied(false);
          setMsg((prev) =>
            prev === "Turn on location to log your drive." ? null : prev,
          );
          if (clockState === "clocked_in") {
            void post("ping", { latitude: lat, longitude: lng }).catch(
              () => {},
            );
          }
        }}
      />
    </div>
  );
}

// ── Recap form (renders the full custom template) ───────────────────────────


// ── Chrome ──────────────────────────────────────────────────────────────────
// Matches /approve cream chrome so a dead or live check-in link still
// looks like Ignite — not a blank Tailwind canvas, and never /login.
const IGNITE_HOME = "https://www.igniteproductions.co/";
const IGNITE_SUPPORT = "staffing@igniteproductions.co";

function Shell({
  children,
  framed = false,
  brand,
}: {
  children: ReactNode;
  framed?: boolean;
  brand?: Context["brand"] | null;
}) {
  return (
    <div className="spark-checkin" data-spark-mode="light" style={wrap}>
      <div style={{ width: "100%", maxWidth: 560 }}>
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            marginBottom: 16,
          }}
        >
          <a
            href={IGNITE_HOME}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 10,
              textDecoration: "none",
            }}
          >
            <img
              src="/legal/spark-logo.png"
              alt="Spark by Ignite"
              style={{ height: 38, width: "auto" }}
            />
          </a>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <FieldLangToggle />
            {hasCheckinBrandBadge(brand) && brand ? (
              <TenantLogo
                variant="header"
                tone="light"
                name={brand.name}
                requestUrlName={brand.requestUrlName}
                image={brand.image}
                logoUrl={brand.logoUrl}
              />
            ) : null}
          </div>
        </header>
        {framed ? (
          <div
            style={{
              background: "#ffffff",
              border: "1px solid #e7e5e4",
              borderRadius: 24,
              padding: "28px 24px",
              boxShadow: "0 1px 2px rgba(28, 25, 23, 0.04)",
            }}
          >
            {children}
          </div>
        ) : (
          children
        )}
        <p
          style={{
            marginTop: 24,
            textAlign: "center",
            fontSize: 12,
            color: "#a8a29e",
          }}
        >
          Questions?{" "}
          <a href={`mailto:${IGNITE_SUPPORT}`} style={{ color: "#78716c" }}>
            {IGNITE_SUPPORT}
          </a>
          {" · "}
          <a href={IGNITE_HOME} style={{ color: "#78716c" }}>
            igniteproductions.co
          </a>
        </p>
      </div>
    </div>
  );
}

