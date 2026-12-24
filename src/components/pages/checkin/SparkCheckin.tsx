import "./checkinPolish.css";
import { timedFetch } from "./timedFetch";
import { reportFieldIssue } from "./fieldIssues";
import {
  formatQueuedRecapRefusalDetail,
  useCheckinBuildUpdate,
} from "./checkinUpdateBanner";
import CheckinStepBar from "./CheckinStepBar";
import { checkinSteps } from "./checkinSteps";
import { SwipeToConfirm } from "@/motion/ConfirmGestures";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import { parseClockInGeofencePrompt } from "@/components/staffing/geofenceHelpers";
import {
  TIMESHEET_CLOCKED_IN_HINT,
  TIMESHEET_INTRO,
  workedHours,
} from "./timesheetOnly";
import {
  PHOTOS_ONLY_CLOCKED_IN_HINT,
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
  Clock,
  Context,
} from "./checkinTypes";
import {
  CHECKIN_CLASSES,
  checkinAccentVars,
  inkAccentOnLight,
  inkOnAccent,
  safeButtonAccent,
} from "./checkinStyles";
import {
  readOpenRecap,
  saveDraftPhotoFile,
  writeDraftPhotos,
  writeOpenRecap,
} from "./photoDraft";
import {
  clearDraft,
  clearScopedDraft,
  draftHasAnswers,
  hasRecapDraft,
  readDraft,
  writeDraft,
  type RecapDraft,
} from "./recapDraft";
import {
  buildShiftReceiptMetrics,
  clearShiftReceiptSnapshot,
  computeRecapSamplesCount,
  deriveCheckinSyncPill,
} from "./checkinReceiptAndSync";
import {
  CheckinSyncPill,
} from "./CheckinReceiptCard";
import {
  CLOCK_FETCH_TIMEOUT_MS,
  clearCachedContext,
  purgeInactiveCheckinCache,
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
  discardPendingRecap,
  forgetFiledRecap,
  forgetOldFiledRecaps,
  livePhotoStore,
  partialPhotoWarningBanner,
  pendingRecapBanner,
  pendingRecapToDraftFields,
  readFiledRecap,
  readPartialPhotoWarning,
  readPendingRecap,
  readPendingRecaps,
  queueRetryDelayMs,
  STORAGE_QUOTA_EVENT,
  type PartialPhotoWarning,
  type PendingRecap,
  type StorageQuotaExceededDetail,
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
  flushPendingRoaming,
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
  clearSkipClockSession,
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
  readPastRecapIntent,
  readSkipClockSession,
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
import { RecapPreviewButton } from "./RecapPreviewButton";
import FieldLangToggle from "./FieldLangToggle";
import type { OfflineQueueInspectorItem } from "./OfflineQueueDrawer";
import {
  clearLiveShiftCounter,
  hasSavedLiveCounterActivity,
} from "./liveShiftCounterStorage";
import { showProgramSwitch } from "./programSwitchRules";
import { showStoreFix } from "./storeFixRules";
import {
  payableMileageComplete,
  shouldCollectPayableMileage,
  type PayableMileageClaim,
  type PayableMileageState,
} from "./payableMileage";
import {
  SECOND_SHIFT_LABEL,
  supportsStandingSecondShift,
} from "./secondShift";
import {
  recapOnlyIntro,
} from "./programPickerGate";

const loadIdentifyStep = () => import("./IdentifyStep");
const IdentifyStep = lazy(loadIdentifyStep);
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
const loadOfflineQueueDrawer = () => import("./OfflineQueueDrawer");
const loadShiftReceiptCard = () => import("./ShiftReceiptCard");
const loadCheckinDoneCards = () => import("./CheckinDoneCards");
const loadRoamingShiftCards = () => import("./RoamingShiftCards");
const PayableMileageStep = lazy(loadPayableMileageStep);
const LiveShiftCounterCard = lazy(loadLiveShiftCounterCard);
const ProgramSwitch = lazy(() => import("./ProgramSwitch"));
const StoreFix = lazy(() => import("./StoreFix"));
const ShiftStatusActionCard = lazy(loadShiftStatusActionCard);
const OfflineQueueDrawer = lazy(loadOfflineQueueDrawer);
const CheckinInstallBanner = lazy(() => import("./CheckinInstallBanner"));
const CheckinResourceButtons = lazy(() => import("./CheckinResourceButtons"));
const RecapPreviewSheet = lazy(() =>
  import("./RecapPreview").then((m) => ({ default: m.RecapPreviewSheet })),
);
const LocationPermissionModal = lazy(
  () => import("@/shared/LocationPermissionModal"),
);
const ShiftReceiptCard = lazy(loadShiftReceiptCard);
const TimesheetDoneCard = lazy(() =>
  loadCheckinDoneCards().then((m) => ({ default: m.TimesheetDoneCard })),
);
const ShiftCompleteCard = lazy(() =>
  loadCheckinDoneCards().then((m) => ({ default: m.ShiftCompleteCard })),
);
const RoamingShiftCards = lazy(loadRoamingShiftCards);

const loadRecapFormChunk = () => import("./RecapForm");
const LazyRecapForm = lazy(loadRecapFormChunk);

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

function CheckinCardSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading check-in step"
      style={{
        borderRadius: "var(--spark-radius-control)",
        border: "1px solid rgba(23, 26, 28, 0.08)",
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 12,
        background: "#f8f9f9",
      }}
    >
      <div className="skeleton-block" style={{ height: 12, width: "34%", borderRadius: "var(--spark-radius-control)" }} />
      <div className="skeleton-block" style={{ height: 44, width: "100%", borderRadius: "var(--spark-radius-control)" }} />
      <div className="skeleton-block" style={{ height: 44, width: "100%", borderRadius: "var(--spark-radius-control)" }} />
      <div className="skeleton-block" style={{ height: 52, width: "100%", borderRadius: "var(--spark-radius-control)", marginTop: 4 }} />
    </div>
  );
}

export default function SparkCheckin() {
  const { code = "" } = useParams<{ code: string }>();
  const storeKey = `spark.checkin.${code}`;

  const [ctx, setCtx] = useState<Context | null>(null);
  /** `gone`: the server says there is no such link. Otherwise the page just
   *  could not be loaded, which says nothing about the link or the shift. */
  const [loadErr, setLoadErr] = useState<{ gone: boolean; message: string } | null>(null);
  const [reloading, setReloading] = useState(false);
  const [token, setToken] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(storeKey);
    } catch {
      return null;
    }
  });
  useEffect(() => forgetOldFiledRecaps(), []);
  // One silent resume per page life; Start over suppresses it so the BA who
  // just asked for a fresh form isn't bounced straight back.
  const resumeAttempted = useRef(false);

  // ── Load / refresh context (with the session token if we have one) ─────────
  const refresh = useCallback(async () => {
    if (!code) return;
    // Weak signal or a server hiccup: the shift on screen stays, or the last
    // good copy, so a BA who already opened this link can still clock in and
    // draft a recap.
    const keepShift = () => {
      const cached = readCachedContext<Context>(code);
      setCtx((prev) => prev ?? cached);
      setLoadErr({ gone: false, message: "" });
    };
    try {
      // Session token rides a header, never the URL — keeps the bearer out of
      // access logs / browser history / Referer.
      const res = await timedFetch(`${apiOrigin()}/api/public/checkin/${encodeURIComponent(code)}`, {
        headers: token ? { "X-Checkin-Session": token } : undefined,
      });
      const json = (await res.json()) as Context;
      if (!res.ok || json.error) {
        if (res.status === 404 || json.error === "not_found") {
          const { clearedToken } = purgeInactiveCheckinCache({
            code,
            storeKey,
            hasUnsentWork: hasUnsentWork(readUnsentWork(code)),
          });
          if (clearedToken) {
            if (token) forgetFiledRecap(code, token);
            setToken(null);
          }
          setLoadErr({
            gone: true,
            message: json.message || "This check-in link isn't active.",
          });
          setCtx(null);
        } else {
          keepShift();
        }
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
      keepShift();
    }
  }, [code, token, storeKey]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const loadFailed = Boolean(loadErr && !loadErr.gone);
  useEffect(() => {
    if (!loadFailed) return;
    const again = () => void refresh();
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [loadFailed, refresh]);

  // The answer to a punch carries the new clock. Show it even when the
  // refresh after it fails.
  const applyClock = useCallback(
    (clock: Clock) => {
      setCtx((prev) => {
        // Still loading: the copy on the phone is what a failed load shows.
        const shift = prev ?? readCachedContext<Context>(code);
        if (!shift?.session) return prev;
        const next = { ...shift, session: { ...shift.session, clock } };
        writeCachedContext(code, next);
        return prev && next;
      });
    },
    [code],
  );

  // Fresh visits with no stored session token fetch IdentifyStep in parallel
  // with the initial context request so Step 1 paints immediately with zero
  // waterfall, while returning identified BAs skip IdentifyStep on Clock-In.
  useEffect(() => {
    if (!token) {
      void loadIdentifyStep().catch(() => {});
    }
  }, [token]);

  // Pre-warm split field chunks during idle *after* the check-in shell loads
  // its context so Step 1 (Identify / Clock In) gets 100% of 1-bar store LTE
  // bandwidth first, while RecapForm and shift action cards are cached before
  // entering an offline dead zone.
  useEffect(() => {
    if (!ctx) return;
    const warm = () => {
      void loadRecapFormChunk().catch(() => {});
      // Parts of that form. With no signal it can't open without them.
      void import("./CoBrandRecapCards").catch(() => {});
      void import("./VoiceRecapCard").catch(() => {});
      void import("@/recap/SignaturePad").catch(() => {});
      void import("@/recap/DropOffLocationsField").catch(() => {});
      void loadPayableMileageStep().catch(() => {});
      void loadLiveShiftCounterCard().catch(() => {});
      void loadShiftStatusActionCard().catch(() => {});
      void loadOfflineQueueDrawer().catch(() => {});
      void loadShiftReceiptCard().catch(() => {});
      void loadCheckinDoneCards().catch(() => {});
      void loadIdentifyStep().catch(() => {});
      if (ctx.locationMode === "market" || ctx.session?.mileage?.enabled) {
        void loadRoamingShiftCards().catch(() => {});
      }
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
    const postClock = async (body: Record<string, unknown>) => {
      const res = await postCheckinClock(code, body);
      if (res.clock && body.session === token) applyClock(res.clock);
      return res;
    };
    const flush = () => {
      void flushPendingClock({ code, postClock })
        .then((checkIn) =>
          // A check-out sent before its check-in would count for nothing.
          checkIn === "retry"
            ? checkIn
            : flushPendingClockOut({ code, postClock }),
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
  }, [code, token, applyClock, refresh]);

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
      if (token) clearSkipClockSession(code, token);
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
      if (token) forgetFiledRecap(code, token);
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
  // After a failed refresh the page still knows a recap this phone just sent.
  const hasRecap = Boolean(
    ctx?.session?.hasRecap || (loadFailed && token && readFiledRecap(code, token)),
  );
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
  const [pastRecapIntent, setPastRecapIntent] = useState(() =>
    readPastRecapIntent(code),
  );
  // Calm, non-dismissible warning when phone storage fills up so BAs never
  // lose photos silently during a shift.
  const [storageQuotaWarning, setStorageQuotaWarning] =
    useState<StorageQuotaExceededDetail | null>(null);
  const [quotaActionStatus, setQuotaActionStatus] = useState<string | null>(null);
  const [quotaUploading, setQuotaUploading] = useState(false);
  useEffect(() => {
    const onQuotaExceeded = (ev: Event) => {
      const detail =
        ev instanceof CustomEvent && ev.detail && typeof ev.detail === "object"
          ? (ev.detail as StorageQuotaExceededDetail)
          : { source: "storage" };
      setStorageQuotaWarning(detail);
      setQuotaActionStatus(null);
    };
    window.addEventListener(STORAGE_QUOTA_EVENT, onQuotaExceeded);
    return () => {
      window.removeEventListener(STORAGE_QUOTA_EVENT, onQuotaExceeded);
    };
  }, []);
  const handleQuotaJumpOrUpload = useCallback(async () => {
    if (readPendingRecap(code)) {
      setQuotaUploading(true);
      setQuotaActionStatus(null);
      try {
        const result = await flushQueuedRecap(code);
        if (result === "flushed" || result === "already") {
          setQuotaActionStatus("Queued recap uploaded to Spark.");
          void refresh();
        } else {
          setQuotaActionStatus(
            "Still couldn't finish upload — keep this tab open and tap again when signal improves.",
          );
        }
      } catch {
        setQuotaActionStatus("Upload paused — check signal and tap again.");
      } finally {
        setQuotaUploading(false);
      }
      return;
    }
    const target =
      document.querySelector<HTMLElement>(
        '[data-testid="checkin-submit-recap"], button[type="submit"], input[type="file"]',
      ) ?? null;
    if (target) {
      target.scrollIntoView?.({ behavior: "smooth", block: "center" });
      if (typeof target.focus === "function") target.focus();
      setQuotaActionStatus("Jumped to upload / submit controls below.");
    } else {
      setQuotaActionStatus("Open your recap form to upload your photos directly.");
    }
  }, [code, refresh]);
  // In-place store switch triggered from the clock-in geofence dialog when
  // storeChange is allowed — opens <StoreFix> without wiping the session.
  const [storeFixInitialOpen, setStoreFixInitialOpen] = useState(0);
  const [storeFixSeedCoords, setStoreFixSeedCoords] = useState<{
    latitude?: number;
    longitude?: number;
  } | null>(null);
  const storeFixWrapRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    setPrepOpen(false);
    setPrepViewed(false);
    setStoreFixInitialOpen(0);
    setStoreFixSeedCoords(null);
  }, [code]);
  useEffect(() => {
    setPastRecapIntent(readPastRecapIntent(code));
  }, [code, identified]);
  useEffect(() => {
    if (!priorDaySession) setPriorRecapOpen(false);
  }, [priorDaySession]);
  useEffect(() => {
    if (storeFixInitialOpen <= 0 || !identified) return;
    let cancelled = false;
    let attempts = 0;
    let timer: number | undefined;
    const tryOpen = () => {
      if (cancelled) return;
      const wrapEl = storeFixWrapRef.current;
      if (wrapEl) {
        wrapEl.scrollIntoView?.({ behavior: "smooth", block: "center" });
        const storeFixNode = wrapEl.querySelector('[data-testid="store-fix"]');
        const alreadyExpanded = Boolean(
          storeFixNode?.querySelector("#store-fix-search, #store-fix-name"),
        );
        if (storeFixNode && !alreadyExpanded) {
          const trigger = Array.from(
            storeFixNode.querySelectorAll<HTMLButtonElement>("button"),
          ).find((btn) => /wrong\s+(store|location|venue)\?/i.test(btn.textContent || ""));
          if (trigger) {
            trigger.click();
            return;
          }
        }
        if (alreadyExpanded) return;
      }
      if (attempts < 12) {
        attempts += 1;
        timer = window.setTimeout(tryOpen, 80);
      }
    };
    tryOpen();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [storeFixInitialOpen, identified]);

  // Signed in, but the shift itself never arrived: the start form would ask
  // them to sign in again.
  if (loadFailed && (!ctx || (token && !ctx.session))) {
    return (
      <Shell framed brand={ctx?.brand} accent={accent}>
        <h1
          className="text-2xl font-bold mb-3"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Couldn't load this check-in
        </h1>
        <p className="text-sm text-stone-600 mb-4">
          Check your signal, then tap Try again. Anything saved on this phone
          is still here.
        </p>
        <button
          type="button"
          className={CHECKIN_CLASSES.primaryBtn}
          style={{ width: "100%", flex: "none", minHeight: 48 }}
          disabled={reloading}
          onClick={() => {
            setReloading(true);
            void refresh().finally(() => setReloading(false));
          }}
        >
          {reloading ? "Loading…" : "Try again"}
        </button>
      </Shell>
    );
  }
  if (loadErr?.gone) {
    return (
      <Shell framed brand={ctx?.brand} accent={accent}>
        <h1
          className="text-2xl font-bold"
          style={{ fontFamily: "var(--font-display)" }}
        >
          This check-in link isn't active.
        </h1>
        <p
          className="text-xs text-stone-500 mt-1 mb-3"
        >
          Walk-up check-in
        </p>
        <p className="text-sm text-stone-600 mb-4">{loadErr.message}</p>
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
      <Shell framed accent={accent}>
        <div
          aria-busy="true"
          aria-label="Loading check-in"
          data-testid="checkin-loading-skeleton"
          style={{ display: "flex", flexDirection: "column", gap: 16 }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="skeleton-block" style={{ height: 26, width: "62%", borderRadius: "var(--spark-radius-control)" }} />
            <div className="skeleton-block" style={{ height: 14, width: "84%", borderRadius: "var(--spark-radius-control)" }} />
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
              borderRadius: "var(--spark-radius-control)",
              border: "1px solid rgba(23, 26, 28, 0.08)",
              padding: 16,
              display: "flex",
              flexDirection: "column",
              gap: 12,
              background: "#f8f9f9",
            }}
          >
            <div className="skeleton-block" style={{ height: 12, width: "34%", borderRadius: "var(--spark-radius-control)" }} />
            <div className="skeleton-block" style={{ height: 44, width: "100%", borderRadius: "var(--spark-radius-control)" }} />
            <div className="skeleton-block" style={{ height: 44, width: "100%", borderRadius: "var(--spark-radius-control)" }} />
            <div className="skeleton-block" style={{ height: 52, width: "100%", borderRadius: "var(--spark-radius-control)", marginTop: 4 }} />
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
    Boolean(ctx.template && !ctx.timesheetOnly);
  const prepItemCount =
    resources.length +
    (hasPrepKit ? 1 : 0) +
    (hasBrandReadiness ? 1 : 0) +
    (hasRecapPreview ? 1 : 0);
  const pastDay =
    identified &&
    !ctx.timesheetOnly &&
    !ctx.photosOnly &&
    clockState === "not_started" &&
    isPastDayWalkupSession(ctx.event?.date, ctx.event?.startTime);
  const skipClockToday =
    identified &&
    !ctx.timesheetOnly &&
    !ctx.photosOnly &&
    clockState === "not_started" &&
    !pastDay &&
    readSkipClockSession(code, token);

  return (
    <Shell brand={ctx.brand} accent={accent}>
      <div style={{ width: "100%", maxWidth: 560 }}>
        {hidePriorEvent ? null : <Header ctx={ctx} />}
        {hidePriorEvent ? null : (
          <CheckinStepBar
            accent={safeButtonAccent(accent)}
            steps={checkinSteps({
              identified,
              clockState: ctx.session?.clock.state,
              hasRecap,
              recapOnly:
                Boolean(ctx.recapOnly) ||
                pastDay ||
                skipClockToday ||
                (!identified && pastRecapIntent),
              timesheetOnly: Boolean(ctx.timesheetOnly),
              photosOnly: Boolean(ctx.photosOnly),
            })}
          />
        )}
        {storageQuotaWarning ? (
          <div
            role="alert"
            aria-live="assertive"
            data-testid="checkin-storage-quota-banner"
            style={{
              marginBottom: 12,
              padding: "12px 14px",
              borderRadius: "var(--spark-radius-control)",
              border: "1px solid #b45309",
              background: "#fffbeb",
              color: "#78350f",
              fontSize: 13.5,
              lineHeight: 1.45,
            }}
          >
            <strong style={{ display: "block", marginBottom: 4 }}>
              Your phone storage is full
            </strong>
            <span>
              Spark couldn&apos;t save another backup copy on this device. Upload your
              recap and photos now (or free up space) so nothing is lost.
            </span>
            {quotaActionStatus ? (
              <p
                role="status"
                style={{
                  margin: "6px 0 0",
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: "#92400e",
                }}
              >
                {quotaActionStatus}
              </p>
            ) : null}
            <div style={{ marginTop: 10 }}>
              <button
                type="button"
                disabled={quotaUploading}
                onClick={() => void handleQuotaJumpOrUpload()}
                className={CHECKIN_CLASSES.pillBtn}
                style={{
                  borderColor: "#92400e",
                  background: "#92400e",
                  color: "#ffffff",
                  fontWeight: 700,
                  opacity: quotaUploading ? 0.65 : 1,
                }}
              >
                {quotaUploading
                  ? "Uploading…"
                  : readPendingRecap(code)
                    ? "Upload saved recap now"
                    : "Jump to photo upload"}
              </button>
            </div>
          </div>
        ) : null}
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
          <Suspense fallback={<CheckinCardSkeleton />}>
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
              onPastRecapModeChange={setPastRecapIntent}
              onPreviewRecap={
                ctx.recapOnly || ctx.timesheetOnly
                  ? undefined
                  : (programId) => setPreviewOpen({ programId })
              }
            />
          </Suspense>
        ) : (
          <>
            {(hasStoreFix || hasProgramSwitch) && !hidePriorEvent ? (
              <div
                style={{
                  marginBottom: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                {hasStoreFix ? (
                  <div ref={storeFixWrapRef}>
                    {storeFixInitialOpen > 0 &&
                    storeFixSeedCoords &&
                    typeof storeFixSeedCoords.latitude === "number" &&
                    typeof storeFixSeedCoords.longitude === "number" ? (
                      <p
                        role="status"
                        data-testid="geofence-inplace-storefix-note"
                        style={{
                          margin: "0 0 6px",
                          fontSize: 12.5,
                          fontWeight: 600,
                          color: "#92400e",
                        }}
                      >
                        Switching your store in place using your current GPS — your check-in stays open.
                      </p>
                    ) : null}
                    <Suspense fallback={null}>
                      <StoreFix
                        code={code}
                        token={token as string}
                        ctx={ctx}
                        accent={accent}
                        onMoved={async () => {
                          setStoreFixInitialOpen(0);
                          setStoreFixSeedCoords(null);
                          await refresh();
                        }}
                      />
                    </Suspense>
                  </div>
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
              </div>
            ) : null}
            <CheckedInFlow
              code={code}
              token={token as string}
              ctx={ctx}
              accent={accent}
              clockState={clockState}
              hasRecap={hasRecap}
              onRefresh={refresh}
              onClock={applyClock}
              onStartAnother={startAnother}
              onPriorRecapOpen={setPriorRecapOpen}
              onOpenStoreFixInPlace={
                hasStoreFix && ctx.session?.storeChange?.allowed
                  ? (coords) => {
                      setStoreFixSeedCoords(coords ?? null);
                      setStoreFixInitialOpen((n) => n + 1);
                    }
                  : undefined
              }
              programSwitching={programSwitching}
              programEpoch={programEpoch}
            />
          </>
        )}

        {/* Secondary pre-shift guides, store prep kit, readiness, and shift adjustments
            sit cleanly below the primary Clock In / active shift action in a 1-tap drawer. */}
        {!ctx.photosOnly && prepItemCount > 0 ? (
          <section
            aria-label="Shift prep and resources"
            className={CHECKIN_CLASSES.card}
            style={{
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
                color: "#171a1c",
                font: "inherit",
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 14.5, fontWeight: 700, color: "#171a1c" }}>
                    Shift prep &amp; resources
                  </span>
                  {hasPrepStockRisk ? (
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: "var(--spark-radius-control)",
                        background: "#fffbeb",
                        color: "#92400e",
                        border: "1px solid rgba(180, 83, 9, 0.35)",
                      }}
                    >
                      Stock alert
                    </span>
                  ) : null}
                </div>
                <div style={{ fontSize: 12.5, color: "#5b6469", marginTop: 2 }}>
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
                    borderRadius: "var(--spark-radius-control)",
                    fontSize: 12,
                    fontWeight: 700,
                    fontVariantNumeric: "tabular-nums",
                    background: !prepViewed
                      ? hasPrepStockRisk
                        ? "#b45309"
                        : "#171a1c"
                      : "rgba(23, 26, 28, 0.08)",
                    color: !prepViewed ? "#ffffff" : "#434a4e",
                  }}
                >
                  {prepItemCount}
                </span>
                <ChevronDown
                  size={18}
                  strokeWidth={2}
                  aria-hidden="true"
                  style={{
                    color: "#5b6469",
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
                  borderTop: "1px solid rgba(23, 26, 28, 0.08)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                {resources.length > 0 ? (
                  <div style={{ marginTop: 10 }}>
                    <Suspense fallback={null}>
                      <CheckinResourceButtons resources={resources} accent={accent} />
                    </Suspense>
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
                {hasRecapPreview ? (
                  <RecapPreviewButton onClick={() => setPreviewOpen({ programId: null })} />
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}

        {hidePriorEvent ? null : (
          <div style={{ marginTop: 12 }}>
            <Suspense fallback={null}>
              <CheckinInstallBanner accent={accent} />
            </Suspense>
          </div>
        )}
      </div>
      {previewOpen && !ctx.photosOnly ? (
        <Suspense fallback={null}>
          <RecapPreviewSheet
            code={code}
            programId={previewOpen.programId}
            // After identify the page holds the event's real form; before it,
            // the sheet asks the public preview endpoint.
            context={identified ? ctx : null}
            accent={accent}
            onClose={closePreview}
          />
        </Suspense>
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
          <div className={CHECKIN_CLASSES.helper}>
            {recapOnlyIntro({ hasPrograms: (ctx.eventTypes?.length ?? 0) > 1 })}
          </div>
        </div>
      );
    }
    return (
      <div style={{ marginBottom: 12 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: "2px 0 2px", lineHeight: 1.15 }}>Start your shift</h1>
        <div className={CHECKIN_CLASSES.helper}>
          {ctx.timesheetOnly
            ? TIMESHEET_INTRO
            : ctx.photosOnly
              ? PHOTOS_ONLY_INTRO
              : "Check in, work, then file your recap — all from this page."}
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
      <div className={CHECKIN_CLASSES.helper}>
        {when}
        {when && window_ ? " · " : ""}
        {window_}
      </div>
      {ev.address ? (
        <div className={CHECKIN_CLASSES.helper} style={{ marginTop: 2 }}>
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
        textDecorationColor: "rgba(23, 26, 28, 0.35)",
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
          borderRadius: "var(--spark-radius-control)",
          background: "#f2f4f4",
          border: "1px solid rgba(23, 26, 28, 0.08)",
        }}
      >
        <div
          data-testid="checkin-elapsed-timer"
          aria-label={`Elapsed shift time ${hrs} hours ${mins} minutes`}
          style={{
            fontFamily:
              "var(--font-display, 'Geist', system-ui, -apple-system, sans-serif)",
            fontSize: "clamp(40px, 11vw, 52px)",
            fontWeight: 700,
            lineHeight: 1.04,
            letterSpacing: "-0.03em",
            fontVariantNumeric: "tabular-nums",
            color: "#171a1c",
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
            borderRadius: "var(--spark-radius-control)",
            fontSize: 12.5,
            fontWeight: 700,
            background: queued
              ? "rgba(180, 83, 9, 0.12)"
              : "var(--spark-ok-bg, rgba(23, 104, 62, 0.11))",
            color: queued ? "#92400e" : "var(--spark-ok-ink, #17683e)",
            border: queued
              ? "1px solid rgba(180, 83, 9, 0.28)"
              : "1px solid var(--spark-ok-border, rgba(23, 104, 62, 0.28))",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 7,
              height: 7,
              borderRadius: 999,
              background: queued ? "#d97706" : "var(--spark-ok-ink, #17683e)",
              flexShrink: 0,
            }}
          />
          <span>{queued ? "Checked in · Saved on device" : "Checked in"}</span>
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
        borderRadius: "var(--spark-radius-control)",
        background: "var(--spark-ok-bg, rgba(23, 104, 62, 0.11))",
        border: "1px solid var(--spark-ok-border, rgba(23, 104, 62, 0.28))",
        color: "var(--spark-ok-ink, #17683e)",
        fontFamily:
          "var(--font-display, 'Geist', system-ui, -apple-system, sans-serif)",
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
          background: "var(--spark-ok-ink, #17683e)",
          flexShrink: 0,
        }}
      />
      <span>{formatted}</span>
    </span>
  );
}

/** What the page shows of the saved recaps: changes when one is sent, refused,
 *  edited, or gets a photo further. */
const recapRowsKey = (rows: PendingRecap[]): string =>
  JSON.stringify(
    rows.map((r) => [
      r.id,
      r.editedAt,
      Boolean(r.rejected),
      r.late?.length ?? 0,
      r.files.filter((f) => f.blobName).length,
    ]),
  );

// ── Steps 2-4: clock in/out + recap ─────────────────────────────────────────
function CheckedInFlow({
  code,
  token,
  ctx,
  accent,
  clockState,
  hasRecap,
  onRefresh,
  onClock,
  onStartAnother,
  onPriorRecapOpen,
  onOpenStoreFixInPlace,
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
  /** The clock as the server's answer to a punch gave it. */
  onClock: (clock: Clock) => void;
  onPriorRecapOpen: (open: boolean) => void;
  /** Opens <StoreFix> in place from the geofence prompt when storeChange is allowed. */
  onOpenStoreFixInPlace?: (coords?: { latitude?: number; longitude?: number }) => void;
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
  const skipClockToday = !pastDay && readSkipClockSession(code, token);
  // Second shift is Feel Free + same calendar day only. A prior-day session
  // never presents as a second shift, including while they finish that recap.
  const secondShiftOk = supportsStandingSecondShift({
    mode: ctx.mode,
    brand: ctx.brand,
    recapOnly: ctx.recapOnly,
    eventDate: ctx.event?.date,
    today,
  });
  const updateAvailable = useCheckinBuildUpdate();
  const [busy, setBusy] = useState<"" | "in" | "out">("");
  const [inPhase, setInPhase] = useState<ActionPhase>("idle");
  // Recap-only first landing must still go through payable mileage when enabled
  // — jumping straight to RecapForm used to 400 with needs_payable_mileage.
  // Past-day sessions (and same-day no-clock recap sessions) also skip the
  // clock UI and open the recap directly.
  const bootRecapOnly = Boolean(ctx.recapOnly) && !hasRecap && !leftover;
  const bootPastRecap = !ts && (pastDay || skipClockToday) && !hasRecap && !leftover;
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
  // A saved recap from an earlier shift on this link, open to be fixed. It is
  // sent for that shift, not for this one.
  const [otherShift, setOtherShift] = useState<PendingRecap | null>(null);
  const computeDraftWaiting = useCallback(
    () =>
      hasRecapDraft(code, token) ||
      draftHasAnswers(ctx.session?.recapDraft) ||
      hasSavedLiveCounterActivity(code, token),
    [code, token, ctx.session?.recapDraft],
  );
  const syncLiveCounterIfActive = useCallback(async () => {
    if (ts || !hasSavedLiveCounterActivity(code, token)) return;
    try {
      const { syncLiveCounterToRecapDraft } = await import("./liveShiftCounter");
      syncLiveCounterToRecapDraft({
        code,
        token,
        template: ctx.template ?? null,
        serverDraft: ctx.session?.recapDraft ?? null,
      });
    } catch {
      /* counter remains safely persisted on device if chunk cannot load */
    }
  }, [ts, code, token, ctx.template, ctx.session?.recapDraft]);

  const openRecap = (asNew: boolean) => {
    const finishOpen = () => {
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
    setRecapAsNew(asNew);
    setOtherShift(null);
    if (asNew) {
      setConfirmedPayableMiles(null);
      clearPendingMileage(code);
      setQueuedMileage(null);
      finishOpen();
      return;
    }
    if (!ts && hasSavedLiveCounterActivity(code, token)) {
      void syncLiveCounterIfActive().finally(finishOpen);
      return;
    }
    finishOpen();
  };
  // "Edit recap" on a phone that has no copy of what was sent.
  const [askReplace, setAskReplace] = useState(false);
  const editFiledRecap = () => {
    const here =
      readFiledRecap(code, token) ||
      hasRecapDraft(code, token) ||
      readPendingRecaps(code).some((r) => r.token === token && !r.late && !r.forceNew);
    if (here) openRecap(false);
    else setAskReplace(true);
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
  const [queuedRecaps, setQueuedRecaps] = useState<PendingRecap[]>(() =>
    readPendingRecaps(code),
  );
  // The next one to send. A refused one waits for the BA next to it.
  const queuedRecap = queuedRecaps.find((r) => !r.rejected) ?? null;
  const refusedRecaps = queuedRecaps.filter((r) => r.rejected);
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
    if (open === "existing" && hasRecap && !ctx.recapOnly && !photosOnly) editFiledRecap();
    else if (open === "existing" || (open === "new" && ctx.recapOnly)) openRecap(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    onPriorRecapOpen(showRecap || showMileageStep);
  }, [onPriorRecapOpen, showMileageStep, showRecap]);
  useEffect(() => {
    writeOpenRecap(
      code,
      token,
      showRecap && !otherShift ? (recapAsNew ? "new" : "existing") : null,
    );
  }, [code, token, showRecap, recapAsNew, otherShift]);
  // A queued clock-in is the shift they already started. Treat it as on the
  // clock so they can fill the recap offline instead of staring at Clock in.
  // The same goes for a check-out, on its own or behind that check-in.
  const effectiveClock: Clock["state"] =
    queuedClockOut && (queuedClock || clockState === "clocked_in")
      ? "clocked_out"
      : queuedClock
        ? "clocked_in"
        : clockState;
  const clockInAt = queuedClock?.clockedInAt ?? ctx.session?.clock.clockInAt ?? null;
  const clockOutAt =
    queuedClockOut?.clockedOutAt ??
    (queuedClock ? null : (ctx.session?.clock.clockOutAt ?? null));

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
  }, [showRecap, showMileageStep, leftover, effectiveClock, hasRecap, pastDay, skipClockToday, secondShiftOk]);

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
  const ownQueuedRecap =
    queuedRecaps.find((r) => r.token === token && !r.late && !r.forceNew) ?? null;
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
          recap: queuedRecaps.some((r) => !r.rejected && !r.late),
          recapPhotos: queuedRecaps.some((r) => !r.rejected && r.late),
          rejectedRecap: refusedRecaps.length > 0,
        },
        switchAsked,
      )
    : null;
  const switchNotice = switchBlockedMsg ? (
    <p
      role="alert"
      className={CHECKIN_CLASSES.err}
      style={{ color: "#92400e", fontSize: 14, lineHeight: 1.4 }}
    >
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
    setQueuedRecaps(readPendingRecaps(code));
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
          if (json.clock) onClock(json.clock);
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
    }
    // "none": the page-wide sender got to it first.
    if (result !== "retry") {
      setInPhase("idle");
      setQueuedClock(readPendingClock(code));
      setLostPunch(readLostPunch(code));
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
          if (json.clock) onClock(json.clock);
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
    }
    if (result !== "retry") {
      setQueuedClockOut(readPendingClockOut(code));
      setLostPunch(readLostPunch(code));
      await onRefresh();
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, token, onRefresh]);

  /** Saved punches go in the order they were made. */
  const tryFlushPunches = useCallback(async (): Promise<"sent" | "retry"> => {
    if (readPendingClock(code) || queuedClock) {
      if ((await tryFlushPending()) === "retry") return "retry";
    }
    if (readPendingClockOut(code) || queuedClockOut) {
      if ((await tryFlushClockOut()) === "retry") return "retry";
    }
    return "sent";
  }, [code, queuedClock, queuedClockOut, tryFlushPending, tryFlushClockOut]);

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
      setMsg(null);
      await onRefresh();
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, token, onRefresh]);

  const tryFlushRecap = useCallback(async () => {
    const result = await flushQueuedRecap(code);
    const rows = readPendingRecaps(code);
    if (result === "rejected") {
      const refused = rows
        .filter((r) => r.rejected)
        .sort((a, b) => (b.rejected?.at ?? 0) - (a.rejected?.at ?? 0))[0];
      reportFieldIssue({
        origin: apiOrigin(),
        code,
        kind: "recap_submit_failed",
        detail: formatQueuedRecapRefusalDetail(
          refused?.rejected?.status,
          refused?.rejected?.message,
        ),
        session: token,
      });
    }
    // Same rows, same list: a new one starts the sender below again at once.
    setQueuedRecaps((prev) => (recapRowsKey(prev) === recapRowsKey(rows) ? prev : rows));
    if (result !== "retry" && result !== "rejected") {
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
        await tryFlushPunches();
        if (queuedMileage) await tryFlushMileage();
        if (queuedRoaming.length > 0) await tryFlushRoaming();
        // A refused recap waits for the BA's Try again; flushing it here
        // would only re-read the same refusal on every tick.
        if (queuedRecap) await tryFlushRecap();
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
      queuedRecap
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
    tryFlushPunches,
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

  const clockingRef = useRef(false);

  const clock = async (
    kind: "in" | "out",
    opts?: {
      confirmFar?: boolean;
      overrideCoords?: { latitude?: number; longitude?: number };
      tappedAt?: string;
    },
  ) => {
    if (clockingRef.current) return;
    clockingRef.current = true;
    let dispatched = false;
    try {
    const confirmFar = Boolean(opts?.confirmFar);
    setMsg(null);
    if (confirmFar) setGeofencePrompt(null);
    setBusy(kind);
    if (kind === "in") setInPhase("pending");
    if (kind === "out" && !ts && hasSavedLiveCounterActivity(code, token)) {
      await syncLiveCounterIfActive();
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
    const startingFreshShift =
      kind === "in" && (hasRecap || Boolean(readPendingClockOut(code)));
    // Best-effort geolocation — clocking works even if it's denied/unavailable.
    const withCoords = async (coords: { latitude?: number; longitude?: number }) => {
      try {
        if (kind === "out" && queuedClock) {
          const flushed = await tryFlushPending();
          if (flushed === "retry" || flushed === "rejected") {
            // The check-out goes behind it, with the time of this tap.
            queueOfflineOut(coords, tappedAt);
            return;
          }
        }
        // Punches of the shift before go first: this one would take their place.
        if (startingFreshShift && (await tryFlushPunches()) === "retry") {
          setInPhase("idle");
          setMsg(
            "Your last check-in or check-out is still on this phone. Keep this page open until it sends, then check in again.",
          );
          return;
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
          // Any server fault counts here: the tap and its time are kept.
          const notTaken = isOfflineClockFailure({ status: res.status }) || res.status >= 500;
          if (kind === "in" && notTaken) {
            setInPhase("success");
            await holdActionSuccess();
            queueOfflineIn(coords, tappedAt, confirmFar);
            return;
          }
          if (kind === "out" && notTaken) {
            queueOfflineOut(coords, tappedAt);
            return;
          }
          if (kind === "in") setInPhase("idle");
          setMsg(json.message || "Couldn't record that.");
          return;
        }
        if (json.clock) onClock(json.clock);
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
        clockingRef.current = false;
        setBusy("");
      }
    };
    if (opts?.overrideCoords) {
      dispatched = true;
      void withCoords(opts.overrideCoords);
    } else if (navigator.geolocation) {
      // An iPhone may first ask to share the location, and waits for the
      // answer. A phone put away or a page closed meanwhile keeps the tap.
      const located = () => {
        document.removeEventListener("visibilitychange", putAway);
        window.removeEventListener("pagehide", putAway);
      };
      let kept = false;
      const putAway = (event: Event) => {
        if (event.type !== "pagehide" && document.visibilityState !== "hidden") return;
        // One of the shift before is still on the phone: its place is taken.
        if (startingFreshShift && (readPendingClock(code) || readPendingClockOut(code))) return;
        located();
        kept = true;
        if (kind === "in") queueOfflineIn({}, tappedAt, confirmFar);
        else queueOfflineOut({}, tappedAt);
        clockingRef.current = false;
        setInPhase("idle");
        setBusy("");
      };
      document.addEventListener("visibilitychange", putAway);
      window.addEventListener("pagehide", putAway);
      try {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            located();
            if (kept) return;
            void withCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
          },
          (geoErr) => {
            located();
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
            if (!kept) void withCoords({});
          },
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
        );
        dispatched = true;
      } catch {
        located();
        dispatched = true;
        void withCoords({});
      }
    } else {
      dispatched = true;
      void withCoords({});
    }
    } finally {
      if (!dispatched) {
        clockingRef.current = false;
        setBusy("");
      }
    }
  };

  // ── Drive (odometer) & Sampling stops (lazy-loaded only for roaming/mileage shifts) ──
  const mileage = ctx.session?.mileage;
  const [gpsDenied, setGpsDenied] = useState(false);
  const [showLocationGuide, setShowLocationGuide] = useState(false);
  const stops = ctx.session?.stops ?? [];
  const showStopCard = shouldShowSamplingStopCard({
    clockState,
    locationMode: ctx.locationMode,
    brand: ctx.brand,
  });
  const showRoamingCards =
    showStopCard || Boolean(mileage?.enabled && effectiveClock === "clocked_in");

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
      queuedRecap,
  );
  const hasRejectedWork = Boolean(lostPunch || refusedRecaps.length > 0);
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

  /** Late photos have nothing to edit, and an earlier shift's recap opens only
   *  on the same form. */
  const canEditRow = (row: PendingRecap) =>
    !row.late &&
    (row.token === token || Boolean(row.templateId && row.templateId === ctx.template?.id));

  const queueInspectorItems: OfflineQueueInspectorItem[] = [];
  if (queuedClock) {
    queueInspectorItems.push({
      id: `clock-in-${queuedClock.id}`,
      kind: "clock",
      title: "Check in",
      detail: `Saved at ${formatSavedClockTime(queuedClock.clockedInAt)}`,
    });
  }
  if (queuedClockOut) {
    queueInspectorItems.push({
      id: `clock-out-${queuedClockOut.id}`,
      kind: "clock",
      title: "Check out",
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
  for (const row of queuedRecaps) {
    queueInspectorItems.push({
      id: `recap-${row.id}`,
      kind: "recap",
      title: row.late ? "Recap photos" : photosOnly ? "Photos" : "Event recap",
      detail: row.late
        ? `${row.late.length} photo${row.late.length === 1 ? "" : "s"} · recap sent ${formatSavedClockTime(row.submittedAt)}`
        : `${row.files.length} photo${row.files.length === 1 ? "" : "s"} · saved ${formatSavedClockTime(row.submittedAt)}`,
      error: row.rejected ? (row.late ? pendingRecapBanner(row) : row.rejected.message) : null,
      rejected: Boolean(row.rejected),
      late: Boolean(row.late),
      canEdit: canEditRow(row),
    });
  }

  const handleRetryQueue = () => {
    if (retryingQueue) return;
    setRetryingQueue(true);
    void (async () => {
      try {
        await tryFlushPunches();
        if (queuedMileage) await tryFlushMileage();
        if (queuedRoaming.length > 0) await tryFlushRoaming();
        if (queuedRecaps.length > 0) {
          for (const row of refusedRecaps) clearRecapRejection(code, undefined, row.id);
          await tryFlushRecap();
        }
      } finally {
        setRetryingQueue(false);
      }
    })();
  };

  const handleRetryQueueItem = (item: OfflineQueueInspectorItem) => {
    if (item.kind === "recap") {
      if (retryingQueue || sendingQueuedRecap) return;
      const id = item.id.slice("recap-".length);
      if (item.rejected) clearRecapRejection(code, undefined, id);
      setSendingQueuedRecap(true);
      void tryFlushRecap().finally(() => setSendingQueuedRecap(false));
      return;
    }
    handleRetryQueue();
  };

  const handleEditQueuedRecap = (id: string) => {
    const pending = readPendingRecap(code, undefined, id);
    setQueueDrawerOpen(false);
    if (!pending) {
      openRecap(false);
      return;
    }
    const other = pending.token === token ? null : pending;
    const owner = pending.token;
    const asNew =
      Boolean(pending.forceNew || (!other && ctx.recapOnly && hasRecap)) && ctx.mode === "tenant";
    const scope = asNew ? "additional" : "shift";
    const show = () => {
      setDraftWaiting(computeDraftWaiting());
      setRecapAsNew(Boolean(pending.forceNew));
      setOtherShift(other);
      setShowMileageStep(false);
      setRecapFormKey((k) => k + 1);
      setShowRecap(true);
    };
    const saved = readDraft(code, owner, scope);
    if (
      saved &&
      draftHasAnswers(saved) &&
      (!saved.submitKey || saved.submitKey === pending.id) &&
      saved.savedAt > (pending.editedAt ?? pending.queuedAt)
    ) {
      // They went on with it after it was refused. Open that.
      writeDraft(code, owner, { ...saved, submitKey: pending.id }, scope);
      show();
      return;
    }
    if (saved?.submitKey && saved.submitKey !== pending.id && draftHasAnswers(saved)) {
      setShowRecap(false);
      setMsg("You have another recap started. Send that one first, then edit this one.");
      return;
    }
    const draftPhotos = pending.files.map((f) => ({
      id: f.id,
      blobName: f.blobName,
      category: f.category,
      name: f.filename,
      type: f.contentType,
      ...(f.sha256 ? { sha256: f.sha256 } : {}),
    }));
    const draft: RecapDraft = {
      ...(pending.draft ?? pendingRecapToDraftFields(pending)),
      v: 1,
      savedAt: Date.now(),
      photos: draftPhotos,
      submitKey: pending.id,
      ...(pending.filed ? { filed: true } : {}),
    };
    writeDraft(code, owner, draft, scope);
    writeDraftPhotos(code, owner, draftPhotos, undefined, scope);
    void (async () => {
      const store = livePhotoStore();
      for (const f of pending.files) {
        if (f.blobName) continue;
        try {
          const blob = await store.get(f.id);
          if (blob) await saveDraftPhotoFile(code, owner, f.id, blob);
        } catch {
          /* best-effort photo blob recovery */
        }
      }
      show();
    })();
  };

  const handleDiscardQueuedRecap = (id: string) => {
    const pending = readPendingRecap(code, undefined, id);
    void discardPendingRecap(code, undefined, undefined, id).finally(() => {
      if (pending && !pending.late) {
        clearScopedDraft(code, pending.token, pending.forceNew ? "additional" : "shift");
      }
      setQueuedRecaps(readPendingRecaps(code));
      setDraftWaiting(computeDraftWaiting());
      setSwitchAsked("");
    });
  };

  const queueDrawerNode = queueDrawerOpen ? (
    <Suspense fallback={null}>
      <OfflineQueueDrawer
        open={queueDrawerOpen}
        isOnline={isOnline}
        retrying={retryingQueue || sendingQueuedRecap || busy !== ""}
        items={queueInspectorItems}
        onClose={() => setQueueDrawerOpen(false)}
        onRetryAll={handleRetryQueue}
        onRetryItem={handleRetryQueueItem}
        onEditRecap={(item) => handleEditQueuedRecap(item.id.slice("recap-".length))}
        onDiscardRecap={(item) => handleDiscardQueuedRecap(item.id.slice("recap-".length))}
      />
    </Suspense>
  ) : null;

  const syncPillNode = (
    <>
      <CheckinSyncPill
        state={syncPill}
        onInspectQueue={() => setQueueDrawerOpen(true)}
      />
      {queueDrawerNode}
    </>
  );

  const dockedSyncToneStyle: Record<
    typeof syncPill.tone,
    { bg: string; fg: string; border: string; dot: string }
  > = {
    synced: { bg: "#ecfdf5", fg: "#065f46", border: "#a7f3d0", dot: "#10b981" },
    draft: { bg: "#ffffff", fg: "#2c3235", border: "#d5d9da", dot: "#5b6469" },
    offline: { bg: "#fffbeb", fg: "#92400e", border: "#fcd34d", dot: "#d97706" },
    attention: { bg: "#fef2f2", fg: "#991b1b", border: "#fca5a5", dot: "#dc2626" },
  };
  const dockedSyncIndicator = syncPill.visible ? (
    <button
      type="button"
      data-testid="recap-docked-sync-pill"
      onClick={() => setQueueDrawerOpen(true)}
      aria-label={`${syncPill.label} — inspect offline queue`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        minHeight: 44,
        padding: "4px 11px",
        borderRadius: "var(--spark-radius-control)",
        fontSize: 12.5,
        fontWeight: 600,
        background: dockedSyncToneStyle[syncPill.tone].bg,
        color: dockedSyncToneStyle[syncPill.tone].fg,
        border: `1px solid ${dockedSyncToneStyle[syncPill.tone].border}`,
        cursor: "pointer",
        touchAction: "manipulation",
        maxWidth: "100%",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 7,
          height: 7,
          borderRadius: 999,
          background: dockedSyncToneStyle[syncPill.tone].dot,
          flexShrink: 0,
        }}
      />
      <span
        style={{
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {syncPill.label}
      </span>
    </button>
  ) : null;

  /** Everything saved on this phone that has not (all) been sent. */
  const savedWork = (
    <>
      {lostPunch ? (
        <div
          role="alert"
          style={{
            marginTop: 12,
            padding: "10px 12px",
            borderRadius: "var(--spark-radius-control)",
            border: "1px solid #b91c1c",
            background: "#fef2f2",
            color: "#7f1d1d",
            fontSize: 14,
            lineHeight: 1.4,
          }}
        >
          <strong>
            Your{" "}
            {lostPunch.inAt
              ? `${formatSavedClockTime(lostPunch.inAt) || "saved"} clock-in and `
              : ""}
            {formatSavedClockTime(lostPunch.at) || "saved"} clock-
            {lostPunch.kind === "in" ? "in" : "out"} didn't save.
          </strong>{" "}
          It was held while you had no service and couldn't be recorded
          afterwards. Tell your lead the time so your hours can be fixed.
          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              className={CHECKIN_CLASSES.pillBtn}
              onClick={() => {
                clearLostPunch(code);
                setLostPunch(null);
              }}
              style={{
                borderColor: "#b91c1c",
                color: "#7f1d1d",
              }}
            >
              Got it
            </button>
          </div>
        </div>
      ) : null}
      {queuedClock ? (
        <p className={CHECKIN_CLASSES.err} style={{ color: "#92400e" }}>
          {offlineClockBanner(queuedClock.clockedInAt)}
        </p>
      ) : null}
      {queuedClockOut ? (
        <p className={CHECKIN_CLASSES.err} style={{ color: "#92400e" }}>
          {offlineClockOutBanner(queuedClockOut.clockedOutAt)}
        </p>
      ) : null}
      {queuedMileage ? (
        <p className={CHECKIN_CLASSES.err} style={{ color: "#92400e" }}>
          {offlineMileageBanner()}
        </p>
      ) : null}
      {queuedRecaps.filter((r) => !r.rejected).map((row) => (
        <div
          key={row.id}
          className={CHECKIN_CLASSES.err}
          style={{ color: "#92400e" }}
          role="status"
          data-testid="checkin-waiting-recap"
        >
          {pendingRecapBanner(row)}
          {row.late ? null : (
            <Suspense fallback={null}>
              <ShiftReceiptCard
                metrics={buildShiftReceiptMetrics({
                  workedHoursValue: workedHours(clockInAt, clockOutAt),
                  clockInAt,
                  clockOutAt,
                  recapOnly: Boolean(ctx.recapOnly),
                  photosOnly,
                  // Its own numbers, not those of the recap filed before it.
                  snapshot: null,
                  pendingRecapFilesCount: row.files.length,
                  pendingRecapSamplesCount: computeRecapSamplesCount({
                    productSamples: row.productSamples,
                    totalEngagements: row.totalEngagements,
                  }),
                  isQueuedOffline: true,
                })}
              />
            </Suspense>
          )}
          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              className={CHECKIN_CLASSES.pillBtn}
              disabled={sendingQueuedRecap}
              onClick={() => {
                setSendingQueuedRecap(true);
                void tryFlushRecap().finally(() => setSendingQueuedRecap(false));
              }}
              style={{
                borderColor: "#92400e",
                color: "#92400e",
              }}
            >
              {sendingQueuedRecap ? "Sending…" : "Send now"}
            </button>
          </div>
        </div>
      ))}
      {partialPhotoWarning ? (
        <div
          role="alert"
          style={{
            marginTop: 12,
            padding: "10px 12px",
            borderRadius: "var(--spark-radius-control)",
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
              className={CHECKIN_CLASSES.pillBtn}
              onClick={() => {
                clearPartialPhotoWarning(code);
                setPartialPhotoWarning(null);
              }}
              style={{
                borderColor: "#b45309",
                color: "#78350f",
              }}
            >
              Got it
            </button>
          </div>
        </div>
      ) : null}
      {refusedRecaps.map((row) => (
        <div
          key={row.id}
          role="alert"
          data-testid="checkin-refused-recap"
          style={{
            marginTop: 12,
            padding: "10px 12px",
            borderRadius: "var(--spark-radius-control)",
            border: "1px solid #b91c1c",
            background: "#fef2f2",
            color: "#7f1d1d",
            fontSize: 14,
            lineHeight: 1.4,
          }}
        >
          {pendingRecapBanner(row)}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            {canEditRow(row) ? (
              <button
                type="button"
                className={CHECKIN_CLASSES.pillBtn}
                onClick={() => handleEditQueuedRecap(row.id)}
                style={{
                  borderColor: "#171a1c",
                  background: "#171a1c",
                  color: "#ffffff",
                }}
              >
                Edit &amp; fix
              </button>
            ) : null}
            <button
              type="button"
              className={CHECKIN_CLASSES.pillBtn}
              onClick={() => {
                // Lifts the hold; the fresh row re-runs the flush effect.
                clearRecapRejection(code, undefined, row.id);
                setQueuedRecaps(readPendingRecaps(code));
              }}
              style={{
                borderColor: "#b91c1c",
                color: "#7f1d1d",
              }}
            >
              Try again
            </button>
          </div>
        </div>
      ))}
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
      <div className={CHECKIN_CLASSES.card}>
        <p className={CHECKIN_CLASSES.helper} style={{ margin: 0 }}>
          Switching your program…
        </p>
      </div>
    );
  }

  if (showRecap) {
    return (
      <>
        {queueDrawerNode}
        <Suspense
          fallback={
            <div className={CHECKIN_CLASSES.card}>
              <p className={CHECKIN_CLASSES.helper} style={{ margin: 0 }}>
                {photosOnly ? "Opening photos…" : "Opening recap form…"}
              </p>
            </div>
          }
        >
          <LazyRecapForm
            key={`recap-${recapFormKey}-${programEpoch}`}
            onDraftAdopted={() => setRecapFormKey((k) => k + 1)}
            syncIndicator={dockedSyncIndicator}
            code={code}
            token={otherShift?.token ?? token}
            template={ctx.template ?? null}
            coBrands={ctx.coBrands ?? null}
            photoBuckets={ctx.photoBuckets}
            storeIdentity={
              otherShift
                ? otherShift.storeName != null
                  ? { name: otherShift.storeName, number: otherShift.storeNumber ?? "" }
                  : null
                : (ctx.storeIdentity ?? null)
            }
            storeNumberAsk={
              otherShift
                ? otherShift.storeNumberShown != null
                  ? { number: otherShift.storeNumberShown }
                  : null
                : (ctx.storeNumberAsk ?? null)
            }
            accent={accent}
            brandName={ctx.brand.name || ""}
            // This shift's date and store are not those of an earlier one.
            eventDate={otherShift ? null : ctx.event?.date}
            eventAddress={otherShift ? null : (ctx.event?.address ?? null)}
            eventName={otherShift ? null : (ctx.event?.name ?? null)}
            programName={ctx.event?.eventType?.name ?? null}
            photosOnly={photosOnly}
            forceNew={
              (recapAsNew || Boolean(!otherShift && ctx.recapOnly && hasRecap)) &&
              ctx.mode === "tenant"
            }
            recapOnly={Boolean(ctx.recapOnly)}
            shiftLabel={
              otherShift
                ? otherShift.shiftLabel
                : recapAsNew && !secondShiftOk && !pastDay && ctx.mode === "tenant"
                  ? "auto"
                  : undefined
            }
            serverDraft={
              otherShift
                ? null
                : (recapAsNew || Boolean(ctx.recapOnly && hasRecap)) && ctx.mode === "tenant"
                  ? (ctx.session?.additionalRecapDraft ?? null)
                  : (ctx.session?.recapDraft ?? null)
            }
            payableMiles={
              otherShift
                ? null
                : (confirmedPayableMiles ??
                  (recapAsNew ? null : activePayable?.claim?.payableMiles) ??
                  null)
            }
            onCancel={() => {
              if (otherShift) {
                setShowRecap(false);
                return;
              }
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
              if (!recapAsNew) clearLiveShiftCounter(code, otherShift?.token ?? token);
              setShowRecap(false);
              // Photos that did not go along are still in the line.
              setQueuedRecaps(readPendingRecaps(code));
              await onRefresh();
            }}
            onQueued={() => {
              setShowRecap(false);
              setQueuedRecaps(readPendingRecaps(code));
            }}
          />
        </Suspense>
      </>
    );
  }

  if (askReplace && hasRecap) {
    return (
      <>
        {syncPillNode}
        <div className={CHECKIN_CLASSES.card} data-testid="checkin-replace-recap">
          <h2 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 6px" }}>
            This replaces the recap you already sent
          </h2>
          <p className={CHECKIN_CLASSES.helper} style={{ margin: 0 }}>
            This phone has no copy of that recap, so the form opens blank. If
            you send it, fill in every answer again: the new answers take the
            place of the old ones. Photos you already sent stay.
          </p>
          <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
            <button
              type="button"
              className={CHECKIN_CLASSES.primaryBtn}
              onClick={() => {
                setAskReplace(false);
                openRecap(false);
              }}
            >
              Open a blank recap
            </button>
            <button
              type="button"
              className={CHECKIN_CLASSES.secondaryBtn}
              onClick={() => setAskReplace(false)}
            >
              Keep the recap I sent
            </button>
          </div>
        </div>
      </>
    );
  }

  if (leftover) {
    const offerFinish = offerFinishPriorRecap({
      hasRecap,
      clockState: effectiveClock,
      recapOnly: ctx.recapOnly,
      hasUnsubmittedWork: draftWaiting || queuedRecaps.length > 0,
    });
    const finishLabel = finishPriorRecapLabel(ctx.event?.date);
    return (
      <div className={CHECKIN_CLASSES.card}>
        <div
          style={{
            color: "#434a4e",
            fontSize: 12,
            opacity: 1,
          }}
        >
          Today
        </div>
        <button
          type="button"
          className={CHECKIN_CLASSES.primaryBtn}
          style={{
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
            className={CHECKIN_CLASSES.secondaryBtn}
            style={{
              width: "100%",
              flex: "none",
              marginTop: 10,
              minHeight: 44,
              padding: "10px 14px",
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
              className={CHECKIN_CLASSES.helper}
              style={{
                margin: "16px 0 8px",
                textAlign: "center",
              }}
            >
              {FORGOT_PAST_RECAP_HINT}
            </p>
            <button
              type="button"
              className={CHECKIN_CLASSES.secondaryBtn}
              style={{
                width: "100%",
                flex: "none",
                minHeight: 56,
                fontWeight: 700,
                lineHeight: 1.35,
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
        {msg ? <p className={CHECKIN_CLASSES.err}>{msg}</p> : null}
        {switchNotice}
      </div>
    );
  }

  if (ts && effectiveClock === "clocked_out") {
    return (
      <>
        {syncPillNode}
        <Suspense fallback={<CheckinCardSkeleton />}>
          <TimesheetDoneCard
            ctx={ctx}
            clockInAt={clockInAt}
            queuedClock={queuedClock}
            queuedClockOut={queuedClockOut}
            msg={msg}
            switchNotice={switchNotice}
            onStartAnother={requestStartAnother}
          />
        </Suspense>
      </>
    );
  }

  if (
    hasRecap &&
    clockState !== "clocked_in" &&
    effectiveClock !== "clocked_in" &&
    !leftover
  ) {
    return (
      <>
        {syncPillNode}
        <Suspense fallback={<CheckinCardSkeleton />}>
          <ShiftCompleteCard
            code={code}
            token={token}
            ctx={ctx}
            accent={accent}
            clockInAt={clockInAt}
            queuedClockOut={queuedClockOut}
            ownQueuedRecap={ownQueuedRecap}
            savedWork={savedWork}
            hasQueuedWork={hasQueuedWork}
            photosOnly={photosOnly}
            pastDay={pastDay}
            secondShiftOk={secondShiftOk}
            pending={pending}
            busy={busy}
            msg={msg}
            switchNotice={switchNotice}
            onClockIn={() => void clock("in")}
            onOpenRecap={openRecap}
            onRequestStartAnother={requestStartAnother}
            onBlockIfUnsent={blockIfUnsent}
            onStartAnother={onStartAnother}
          />
        </Suspense>
      </>
    );
  }

  const swipeAccent = safeButtonAccent(accent);
  const swipeInk = inkOnAccent(swipeAccent);

  const renderShiftActions = (compact: boolean) => {
    const compactStyle: CSSProperties | undefined = compact
      ? { minHeight: 44, padding: "10px 12px", fontSize: 14 }
      : undefined;
    if (ts) {
      return (
        <>
          {effectiveClock === "not_started" && !pastDay ? (
            compact ? (
              <ActionMorphButton
                className={CHECKIN_CLASSES.primaryBtn}
                style={compactStyle}
                disabled={busy !== ""}
                onClick={() => clock("in")}
                phase={inPhase}
                pendingLabel="Checking in…"
                successLabel="Checked in"
              >
                Check in
              </ActionMorphButton>
            ) : (
              <SwipeToConfirm
                label="Check in"
                busyLabel="Checking in…"
                doneLabel="Checked in"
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
              <button
                type="button"
                className={CHECKIN_CLASSES.primaryBtn}
                style={compactStyle}
                disabled={busy !== ""}
                onClick={() => clock("out")}
              >
                {busy === "out" ? "Checking out…" : "Check out"}
              </button>
            ) : (
              <SwipeToConfirm
                label="Check out"
                busyLabel="Checking out…"
                doneLabel="Checked out"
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
            <button
              type="button"
              className={CHECKIN_CLASSES.primaryBtn}
              style={compactStyle}
              onClick={() => openRecap(false)}
            >
              Add photos
            </button>
          ) : null}
          {effectiveClock === "not_started" && !leftover && !pastDay ? (
            compact ? (
              <ActionMorphButton
                className={CHECKIN_CLASSES.primaryBtn}
                style={compactStyle}
                disabled={busy !== ""}
                onClick={() => clock("in")}
                phase={inPhase}
                pendingLabel="Checking in…"
                successLabel="Checked in"
              >
                Check in
              </ActionMorphButton>
            ) : (
              <SwipeToConfirm
                label="Check in"
                busyLabel="Checking in…"
                doneLabel="Checked in"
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
              <button
                type="button"
                className={CHECKIN_CLASSES.primaryBtn}
                style={compactStyle}
                onClick={() => openRecap(false)}
              >
                {ownQueuedRecap ? "Edit saved photos" : "Add photos"}
              </button>
              <button
                type="button"
                className={CHECKIN_CLASSES.secondaryBtn}
                style={compactStyle}
                disabled={busy !== ""}
                onClick={() => clock("out")}
              >
                {busy === "out" ? "Checking out…" : "Check out"}
              </button>
            </>
          ) : null}
          {effectiveClock === "clocked_in" && hasRecap ? (
            <>
              {compact ? (
                <button
                  type="button"
                  className={CHECKIN_CLASSES.primaryBtn}
                  style={compactStyle}
                  disabled={busy !== ""}
                  onClick={() => clock("out")}
                >
                  {busy === "out" ? "Checking out…" : "Check out"}
                </button>
              ) : (
                <SwipeToConfirm
                  label="Check out"
                  busyLabel="Checking out…"
                  doneLabel="Checked out"
                  accent={swipeAccent}
                  textColor={swipeInk}
                  busy={busy === "out"}
                  disabled={busy !== ""}
                  onConfirm={() => clock("out")}
                />
              )}
              <button
                type="button"
                className={CHECKIN_CLASSES.secondaryBtn}
                style={compactStyle}
                onClick={() => openRecap(false)}
              >
                Add more photos
              </button>
            </>
          ) : null}
          {effectiveClock === "clocked_out" && !hasRecap ? (
            <>
              <button
                type="button"
                className={CHECKIN_CLASSES.primaryBtn}
                style={compactStyle}
                onClick={() => openRecap(false)}
              >
                Add photos
              </button>
              {ctx.mode === "tenant" && !leftover && !pastDay ? (
                <button
                  type="button"
                  className={CHECKIN_CLASSES.secondaryBtn}
                  style={compactStyle}
                  disabled={busy !== ""}
                  onClick={() => clock("in")}
                >
                  {busy === "in" ? "Checking in…" : "Check in"}
                </button>
              ) : null}
            </>
          ) : null}
        </>
      );
    }
    return (
      <>
          {effectiveClock === "not_started" && !leftover && (pastDay || skipClockToday) ? (
            <>
              <button
                type="button"
                className={CHECKIN_CLASSES.primaryBtn}
                style={compactStyle}
                onClick={() => openRecap(false)}
              >
                {ownQueuedRecap
                  ? "Edit saved recap"
                  : draftWaiting
                    ? "Continue your recap"
                    : "File recap"}
              </button>
              {!pastDay && skipClockToday ? (
                <button
                  type="button"
                  className={CHECKIN_CLASSES.secondaryBtn}
                  style={compactStyle}
                  disabled={busy !== ""}
                  onClick={() => clock("in")}
                >
                  {busy === "in" ? "Checking in…" : "Check in"}
                </button>
              ) : null}
            </>
          ) : null}
          {effectiveClock === "not_started" && !leftover && !pastDay && !skipClockToday ? (
            compact ? (
              <ActionMorphButton
                className={CHECKIN_CLASSES.primaryBtn}
                style={compactStyle}
                disabled={busy !== ""}
                onClick={() => clock("in")}
                phase={inPhase}
                pendingLabel="Checking in…"
                successLabel="Checked in"
              >
                Check in
              </ActionMorphButton>
            ) : (
              <SwipeToConfirm
                label="Check in"
                busyLabel="Checking in…"
                doneLabel="Checked in"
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
              <button
                type="button"
                className={CHECKIN_CLASSES.primaryBtn}
                style={compactStyle}
                onClick={() => openRecap(false)}
              >
                {ownQueuedRecap
                  ? "Edit saved recap"
                  : draftWaiting
                    ? "Continue your recap"
                    : "File recap"}
              </button>
              <button
                type="button"
                className={CHECKIN_CLASSES.secondaryBtn}
                style={compactStyle}
                disabled={busy !== ""}
                onClick={() => clock("out")}
              >
                {busy === "out" ? "Checking out…" : "Check out"}
              </button>
            </>
          ) : null}

          {effectiveClock === "clocked_in" && hasRecap ? (
            <>
              {compact ? (
                <button
                  type="button"
                  className={CHECKIN_CLASSES.primaryBtn}
                  style={compactStyle}
                  disabled={busy !== ""}
                  onClick={() => clock("out")}
                >
                  {busy === "out" ? "Checking out…" : "Check out"}
                </button>
              ) : (
                <SwipeToConfirm
                  label="Check out"
                  busyLabel="Checking out…"
                  doneLabel="Checked out"
                  accent={swipeAccent}
                  textColor={swipeInk}
                  busy={busy === "out"}
                  disabled={busy !== ""}
                  onConfirm={() => clock("out")}
                />
              )}
              <button
                type="button"
                className={CHECKIN_CLASSES.secondaryBtn}
                style={compactStyle}
                onClick={editFiledRecap}
              >
                Edit recap
              </button>
              {secondShiftOk ? (
                <button
                  type="button"
                  className={CHECKIN_CLASSES.secondaryBtn}
                  style={compactStyle}
                  onClick={() => openRecap(true)}
                >
                  File {SECOND_SHIFT_LABEL.toLowerCase()}
                </button>
              ) : ctx.mode === "tenant" ? (
                <button
                  type="button"
                  className={CHECKIN_CLASSES.secondaryBtn}
                  style={compactStyle}
                  onClick={() => openRecap(true)}
                >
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
                <button
                  type="button"
                  className={CHECKIN_CLASSES.primaryBtn}
                  style={compactStyle}
                  disabled={busy !== ""}
                  onClick={() => clock("in")}
                >
                  {busy === "in" ? "Checking in…" : "Check in"}
                </button>
              ) : null}
              <button
                type="button"
                className={CHECKIN_CLASSES.secondaryBtn}
                style={compactStyle}
                onClick={() => openRecap(false)}
              >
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
      <div className={CHECKIN_CLASSES.card}>
        {effectiveClock === "clocked_in" && clockInAt ? (
          <div>
            <div
              style={{
                color: "#434a4e",
                fontSize: 12,
                textAlign: "center",
                opacity: 1,
              }}
            >
              Check-in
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
                <dt style={{ color: "#5b6469", fontWeight: 500 }}>Since</dt>
                <dd
                  style={{
                    margin: 0,
                    color: "#171a1c",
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
                    borderTop: "1px solid rgba(23, 26, 28, 0.08)",
                    fontSize: 13,
                  }}
                >
                  <dt style={{ color: "#5b6469", fontWeight: 500 }}>Where</dt>
                  <dd style={{ margin: 0, color: "#171a1c", fontWeight: 500, textAlign: "right" }}>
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
                color: "#434a4e",
                fontSize: 13,
                marginTop: 8,
                paddingTop: 8,
                borderTop: "1px solid rgba(23, 26, 28, 0.08)",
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
                      ? "Your hours are running. Check out when you finish."
                      : "Your hours are running. Your recap is still open."}
            </div>
          </div>
        ) : (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div>
            <div style={{ color: "#434a4e", fontSize: 12, opacity: 1 }}>
              Check-in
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
                    effectiveClock === "not_started" && !pastDay && !skipClockToday
                      ? "#a8340f"
                      : "#171a1c",
                }}
              >
                {effectiveClock === "clocked_in"
                  ? "Checked in"
                  : effectiveClock === "clocked_out"
                    ? "Checked out"
                    : pastDay
                      ? "Not started"
                      : skipClockToday
                        ? "No check-in recorded"
                        : "You are not checked in yet"}
              </div>
            </div>
            {effectiveClock === "clocked_in" ? (
              <div className={CHECKIN_CLASSES.helper} style={{ marginTop: 2 }}>
                {queuedClock
                  ? "Saved on this phone. It will send when you're back online."
                  : ts
                    ? TIMESHEET_CLOCKED_IN_HINT
                    : photosOnly
                      ? hasRecap
                        ? PHOTOS_ONLY_SAVED_CLOCKED_IN_HINT
                        : PHOTOS_ONLY_CLOCKED_IN_HINT
                      : hasRecap
                      ? "Your hours are running. Check out when you finish."
                      : "Your hours are running. Your recap is still open."}
              </div>
            ) : null}
            {effectiveClock === "not_started" && !pastDay ? (
              <div className={CHECKIN_CLASSES.helper} style={{ marginTop: 2 }}>
                {skipClockToday
                  ? "File your recap below — your lead adds the hours, or tap Check in if your shift is starting now."
                  : "Tap Check in when you arrive. Your hours start then."}
              </div>
            ) : null}
            {ctx.event?.date || ctx.event?.address ? (
              <div style={{ color: "#434a4e", fontSize: 12, opacity: 1, marginTop: 2 }}>
                {ctx.event?.date ? fmtDay(ctx.event.date) : null}
                {ctx.event?.date && ctx.event?.address ? " · " : null}
                {ctx.event?.address ? (
                  <MapAddressLink address={ctx.event.address} />
                ) : null}
                {effectiveClock === "not_started" &&
                ctx.mode === "tenant" &&
                !ctx.recapOnly &&
                !photosOnly &&
                !leftover ? (
                  <div style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      data-testid="checkin-preclock-change-store"
                      className={CHECKIN_CLASSES.pillBtn}
                      onClick={() => requestStartAnother()}
                    >
                      {ts ? "Wrong location? Change it" : "Wrong store? Change it"}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
            {clockInAt && effectiveClock !== "clocked_in" ? (
              <div style={{ color: "#434a4e", fontSize: 12, opacity: 1, marginTop: 2 }}>
                In {fmtTime(clockInAt)}
                {clockOutAt && !queuedClockOut ? ` · Out ${fmtTime(clockOutAt)}` : ""}
                {queuedClock ? " · saved on this device" : ""}
                {queuedClockOut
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
                borderRadius: "var(--spark-radius-control)",
                fontSize: 12,
                fontWeight: 700,
                background: safeButtonAccent(accent),
                color: inkOnAccent(safeButtonAccent(accent)),
              }}
            >
              Checked in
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
              borderTop: "1px solid rgba(23, 26, 28, 0.08)",
            }}
          >
            <div
              style={{
                fontSize: 12,
                color: "#5b6469",
              }}
            >
              Ask for
            </div>
            {ctx.event.storeManagerName ? (
              <div style={{ fontSize: 15, fontWeight: 600, marginTop: 3, color: "#171a1c" }}>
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
        {/* Wraps, so a slide control has a row to itself next to other buttons. */}
        <div
          ref={shiftActionsRef}
          style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 14 }}
        >
          {renderShiftActions(false)}
        </div>
        {effectiveClock === "not_started" &&
        !ts &&
        !photosOnly &&
        !ctx.recapOnly &&
        !leftover &&
        !pastDay &&
        !skipClockToday &&
        !hasRecap ? (
          <div style={{ marginTop: 10, textAlign: "center" }}>
            <button
              type="button"
              data-testid="checkin-skip-clock-file-recap"
              onClick={() => openRecap(false)}
              style={{
                background: "none",
                border: "none",
                minHeight: 44,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "10px 12px",
                fontSize: 13,
                fontWeight: 600,
                color: "#434a4e",
                textDecoration: "underline",
                textUnderlineOffset: 3,
                cursor: "pointer",
              }}
            >
              Shift already ended and forgot to check in? File recap
            </button>
          </div>
        ) : null}
        {updateAvailable ? (
          <div
            role="status"
            data-testid="checkin-update-available-banner"
            style={{
              marginTop: 12,
              padding: "10px 12px",
              borderRadius: "var(--spark-radius-control)",
              background: "rgba(var(--spark-ink-rgb, 20, 22, 15), 0.05)",
              border: "1px solid rgba(var(--spark-ink-rgb, 20, 22, 15), 0.16)",
              color: "#171a1c",
              fontSize: 13,
              lineHeight: 1.4,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <span>Update available. Refresh to load it — your draft stays saved.</span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className={CHECKIN_CLASSES.pillBtn}
              style={{
                flexShrink: 0,
                fontWeight: 700,
                color: "#171a1c",
                borderColor: "rgba(23, 26, 28, 0.28)",
              }}
            >
              Refresh
            </button>
          </div>
        ) : null}
        {gpsDenied ? (
          <div
            role="status"
            style={{
              marginTop: 12,
              padding: "10px 12px",
              borderRadius: "var(--spark-radius-control)",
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
              className={CHECKIN_CLASSES.pillBtn}
              onClick={() => setShowLocationGuide(true)}
              style={{
                marginTop: 8,
                borderColor: "rgba(154, 52, 18, 0.38)",
                color: "#9a3412",
                fontWeight: 700,
              }}
            >
              How to allow location →
            </button>
          </div>
        ) : null}
        {savedWork}
        {msg ? <p className={CHECKIN_CLASSES.err}>{msg}</p> : null}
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
              type="button"
              className={CHECKIN_CLASSES.secondaryBtn}
              style={{
                width: "100%",
                flex: "none",
                minHeight: 56,
                padding: "16px 18px",
                fontSize: 16,
                fontWeight: 700,
              }}
              onClick={() => requestStartAnother()}
            >
              Start another shift
            </button>
          </div>
        ) : (
          <div>
            <p className={CHECKIN_CLASSES.helper} style={{ margin: "0 0 8px", textAlign: "center" }}>
              {CHECK_IN_ANOTHER_GIG_HINT}
            </p>
            <button
              type="button"
              className={CHECKIN_CLASSES.secondaryBtn}
              style={{
                width: "100%",
                flex: "none",
                minHeight: 56,
                padding: "16px 18px",
                fontSize: 16,
                fontWeight: 700,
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
          type="button"
          onClick={() => requestStartAnother()}
          style={{
            background: "none",
            border: "none",
            minHeight: 44,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "10px 12px",
            fontSize: 15,
            fontWeight: 700,
            lineHeight: 1.35,
            // Dark ink, not the brand accent: a light accent (Long Drink's
            // lime) on the cream page made this link close to invisible.
            color: "#171a1c",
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

      {/* Roaming stops & mileage tracking — lazy-loaded only for market/mileage shifts. */}
      {showRoamingCards ? (
        <Suspense fallback={null}>
          <RoamingShiftCards
            code={code}
            token={token}
            accent={accent}
            showStopCard={showStopCard}
            stops={stops}
            mileage={mileage}
            effectiveClock={effectiveClock}
            queuedRoaming={queuedRoaming}
            onRoamingQueued={setQueuedRoaming}
            onPost={post}
            onRefresh={onRefresh}
            onMessage={setMsg}
            onGpsDenied={() => {
              setGpsDenied(true);
              setShowLocationGuide(true);
            }}
          />
        </Suspense>
      ) : null}

      {effectiveClock === "not_started" ? (
        <p className={CHECKIN_CLASSES.helper} style={{ textAlign: "center" }}>
          {pastDay ? PAST_DAY_NO_CLOCK : "Check in when you arrive to start your shift."}
        </p>
      ) : null}
      {effectiveClock === "clocked_in" && !hasRecap && !ts ? (
        <p className={CHECKIN_CLASSES.helper} style={{ textAlign: "center" }}>
          {photosOnly
            ? "Add your shift photos before or right after checking out."
            : draftWaiting
              ? "Next: continue your recap. Answers stay on this phone — reopen this check-in link if you leave."
              : "Next: file your recap while you're still on site. If it won't go through, check out anyway — you can come back and file it after."}
        </p>
      ) : null}
      {effectiveClock === "clocked_in" && hasRecap ? (
        <p className={CHECKIN_CLASSES.helper} style={{ textAlign: "center" }}>
          Next: check out to finish your shift.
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
            background: "#ffffff",
            borderTop: "1px solid #d5d9da",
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
              borderRadius: "var(--spark-radius-control)",
              padding: "22px 20px",
              background: "var(--spark-surface, #ffffff)",
              border: "1px solid var(--spark-border, #d5d9da)",
              color: "var(--spark-text, #171a1c)",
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
                  fontSize: 12,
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
                color: "var(--spark-text, #171a1c)",
              }}
            >
              Confirm your location
            </h3>
            <p
              style={{
                margin: "0 0 8px",
                fontSize: 14,
                lineHeight: 1.5,
                color: "var(--spark-text-secondary, #434a4e)",
              }}
            >
              {geofencePrompt.message}
            </p>
            <p
              data-testid="geofence-confirm-reassurance"
              style={{
                margin: "0 0 18px",
                fontSize: 13,
                lineHeight: 1.45,
                color: "var(--spark-text-meta, #5b6469)",
              }}
            >
              You&apos;re not blocked. At the right store? Tap{" "}
              <strong style={{ color: "var(--spark-text, #171a1c)" }}>
                Confirm &amp; check in anyway
              </strong>{" "}
              below (GPS can lag briefly on arrival). Don&apos;t start a second
              check-in.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <button
                type="button"
                className={CHECKIN_CLASSES.primaryBtn}
                disabled={busy === "in"}
                onClick={() =>
                  void clock("in", {
                    confirmFar: true,
                    overrideCoords: geofencePrompt.coords,
                    tappedAt: geofencePrompt.tappedAt,
                  })
                }
                style={{
                  width: "100%",
                  minHeight: 46,
                }}
              >
                {busy === "in" ? "Checking in…" : "Confirm & check in anyway"}
              </button>
              {ctx.mode === "tenant" && !ctx.recapOnly ? (
                <button
                  type="button"
                  data-testid="geofence-change-store-btn"
                  className={CHECKIN_CLASSES.secondaryBtn}
                  disabled={busy === "in"}
                  onClick={() => {
                    const promptCoords = geofencePrompt?.coords;
                    setGeofencePrompt(null);
                    if (ctx.session?.storeChange?.allowed && onOpenStoreFixInPlace) {
                      onOpenStoreFixInPlace(promptCoords);
                    } else {
                      requestStartAnother();
                    }
                  }}
                  style={{
                    width: "100%",
                    minHeight: 44,
                    fontWeight: 700,
                  }}
                >
                  {ts || photosOnly
                    ? "Wrong location? Change it"
                    : "Wrong store? Change location"}
                </button>
              ) : null}
              <button
                type="button"
                className={CHECKIN_CLASSES.secondaryBtn}
                disabled={busy === "in"}
                onClick={() => setGeofencePrompt(null)}
                style={{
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
      {showLocationGuide ? (
        <Suspense fallback={null}>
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
        </Suspense>
      ) : null}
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
  accent,
}: {
  children: ReactNode;
  framed?: boolean;
  brand?: Context["brand"] | null;
  accent?: string | null;
}) {
  return (
    <div
      className={CHECKIN_CLASSES.shell}
      data-spark-mode="light"
      style={checkinAccentVars(accent ?? brand?.primaryColor)}
    >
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
              border: "1px solid #e1e5e6",
              borderRadius: "var(--spark-radius-control)",
              padding: "28px 24px",
              boxShadow: "0 1px 2px rgba(23, 26, 28, 0.04)",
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
            color: "#5b6469",
          }}
        >
          Questions?{" "}
          <a href={`mailto:${IGNITE_SUPPORT}`} style={{ color: "#434a4e" }}>
            {IGNITE_SUPPORT}
          </a>
          {" · "}
          <a href={IGNITE_HOME} style={{ color: "#434a4e" }}>
            igniteproductions.co
          </a>
        </p>
      </div>
    </div>
  );
}

