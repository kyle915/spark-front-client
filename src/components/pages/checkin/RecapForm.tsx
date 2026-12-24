import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronDown, Mic, ScanLine } from "lucide-react";
import { reportFieldIssue } from "./fieldIssues";
import { parseLocaleNumber } from "@/utils";
import { tf, useFieldLocale } from "./fieldLocale";
import { numberHint, wantsDecimalKeypad } from "./numberSanity";
import {
  coachModeForBucket,
  isExpenseReceiptBucket,
  RECEIPT_PHOTO_TIP,
} from "./photoBuckets";
import { advisoryFromPhotoCheck, requestPhotoCheck, sha256Hex } from "./photoCheck";
import {
  advisoryFromShelfCoach,
  mergePhotoAdvisories,
  requestShelfCoach,
} from "./shelfCoach";
import {
  mergeVoiceDraft,
  notesFallback,
  productReplaceKey,
  sameAnswer,
  type Answer,
  type VoiceConflict,
  type VoiceDraftResult,
} from "./voiceDraft";
const VoiceRecapCard = lazy(() =>
  import("./VoiceRecapCard").then((m) => ({ default: m.VoiceRecapCard })),
);
const VoiceConflictRow = lazy(() =>
  import("./VoiceRecapCard").then((m) => ({ default: m.VoiceConflictRow })),
);
const VoiceFilledMark = lazy(() =>
  import("./VoiceRecapCard").then((m) => ({ default: m.VoiceFilledMark })),
);
import {
  ensureFileReadableWithRetry,
  materializePickedFile,
} from "./photoReadRetry";
import { PHOTO_CAP } from "./photoCap";
import {
  AUTO_RETRY_DELAYS_MS,
  UNREADABLE_PHOTO_MESSAGE,
  apiOrigin,
  choiceKind,
  compressImage,
  draftPhotoOf,
  fileIsReadable,
  fmtDay,
  isPhotoType,
  photoAnalysis,
  photoPrep,
  photoUploads,
  postCheckinClock,
  postCheckinPayableMileage,
  postCheckinRecap,
  retryableUploadFailure,
} from "./checkinHelpers";
import {
  stalledUploadingCount,
  uploadStallMessage,
} from "./uploadStall";
import type {
  Photo,
  PhotoBucket,
  StoreIdentity,
  StoreNumberAsk,
  Template,
  TemplateField,
  TemplateProduct,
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
  safeButtonAccent,
  secondaryBtn,
} from "./checkinStyles";
const SignaturePad = lazy(() =>
  import("@/recap/SignaturePad").then((m) => ({ default: m.SignaturePad })),
);
import {
  clerkFirstNameError,
  clerkFirstNameValue,
  isLetterType,
  isSignatureType,
  letterValue,
  signatureError,
} from "@/recap/retailerSignoff";
import { CorpoCardYesNo, PhotoBucketZone, PhotoFileInputs, PhotoGrid } from "./RecapPhotoStep";
import {
  engagementsFromSamplesGiven,
  templateHasConsumersSampledField,
} from "@/recap/engagementsFromSamples";
const DropOffLocationsField = lazy(() =>
  import("@/recap/DropOffLocationsField").then((m) => ({
    default: m.DropOffLocationsField,
  })),
);
import {
  isDropOffLocationsField,
  parseDropOffLocations,
  productSamplesFromDropOffs,
  validateDropOffLocationsValue,
} from "@/recap/dropOffLocations";
import {
  isProductsSampledMultiselect,
  matchProductForSampleOption,
  productSampleQtyHelper,
  productSampleQtyUnit,
  productSamplesFromSelections,
} from "@/recap/productsSampledQty";
import { SpendAmountInput } from "@/recap/SpendAmountInput";
import {
  isSpendAmountField,
  spendAmountError,
  spendAmountStored,
} from "@/recap/spendAmount";
import { makeThumbnail } from "@/utils/compressImageForUpload";
import {
  deleteDraftPhotoFiles,
  loadDraftPhotos,
  saveDraftPhotoFile,
  writeDraftPhotos,
  writeOpenRecap,
  type DraftPhoto,
} from "./photoDraft";
import {
  asRecapDraft,
  clearScopedDraft,
  draftHasAnswers,
  draftSavedLabel,
  openRecapDraft,
  readDraft,
  sameAnswers,
  writeDraft,
  type DraftScope,
  type RecapDraft,
  type StoreIdentityDraft,
} from "./recapDraft";
import {
  computeRecapSamplesCount,
  writeShiftReceiptSnapshot,
} from "./checkinReceiptAndSync";
import { buildRecapDraftRequest } from "./recapServerDraft";
import {
  buildCompletenessItems,
  receiptSubmitBlock,
  scrollToCompletenessTarget,
  spendNeedingReceipt,
} from "./checkinCompleteness";
import {
  PhotoQualityWarnings,
  RecapCompletenessChecklist,
} from "./RecapCompleteness";
import QuickCountSteppers from "./QuickCountSteppers";
import { computeCompletionSummary, wantsQuickStepper } from "./oneHandedCheckin";
import { RecapCheckFieldNotes, RecapCheckNotes } from "./RecapCheckNotes";
import { TallyPhotoCard, TallyProposal } from "./TallyPhotoCard";
import { isTallyNumberType, shownProposals, type TallyProposals } from "./tallyRead";
import { ReceiptAdvisoryBanners, ReceiptSpendProposal } from "./ReceiptReadFeedback";
import {
  collectReceiptAdvisories,
  combineReceiptProposals,
  multipleReceiptPhotoIds,
  multipleReceiptsCountOf,
  multipleReceiptsSyntheticRead,
  multipleReceiptSubmitBlock,
  requestReceiptRead,
  shownReceiptProposal,
  waitBrieflyForReceiptReads,
  type ReceiptReadResult,
} from "./receiptRead";
import {
  RECAP_CHECK_MAX_RUNS,
  answersSignature,
  recapCheckAnswers,
  recapCheckItemsForField,
  requestRecapCheck,
  type RecapCheckItem,
} from "./recapCheck";
import {
  analyzePhotoFile,
  classifyPhotoQuality,
  qualityMessage,
  quickPhotoHash,
  type PhotoQualityWarning,
} from "./photoQuality";
import { browserPlayableContentType } from "@/utils/recapFileUrl";
import {
  computeUploadProgress,
  formatUploadProgress,
} from "./uploadProgress";
import {
  adoptOtherSessionDraft,
  findOtherSessionDraft,
  otherSessionDraftBanner,
  restoredDraftBanner,
  type OtherSessionDraft,
} from "./draftRecovery";
import {
  flushPendingClock,
  isOfflineClockFailure,
  offlineClockBanner,
  readPendingClock,
} from "./offlineClock";
import {
  clearPendingRecap,
  enqueueRecap,
  isNavigatorOffline,
  markRecapRejected,
  pendingRecapBanner,
  PhotoUploadTimeoutError,
  postPendingRecap,
  putCheckinPhoto,
  getPhotoUploadDiagnostic,
  NO_SIGNAL_PHOTO_MESSAGE,
  OFFLINE_QUEUED_PHOTO_MESSAGE,
  readFiledRecap,
  readPendingRecap,
  readPendingRecaps,
  settleSentRecap,
  shouldQueueRecapResponse,
  stageOfflinePhotoFile,
  takeRecapTurn,
  writePendingRecap,
  type RecapPostResult,
} from "./offlineRecap";
import {
  flushPendingMileage,
  offlineMileageBanner,
  readPendingMileage,
} from "./offlineMileage";
import { ActionMorphButton } from "@/motion/ActionMorphButton";
import { holdActionSuccess, type ActionPhase } from "@/motion/opsMotion";
import {
  coBrandPhotoCategory,
  isCoBrandPhotoCategory,
  useCoBrandRecap,
  type CoBrandOptions,
} from "./coBrandRecap";
const CoBrandToggleCard = lazy(() =>
  import("./CoBrandRecapCards").then((m) => ({ default: m.CoBrandToggleCard })),
);
const CoBrandSections = lazy(() =>
  import("./CoBrandRecapCards").then((m) => ({ default: m.CoBrandSections })),
);
import { isFieldShown, withoutHiddenValues } from "./fieldConditions";
import {
  formatPayableMiles,
  isMileageCustomFieldName,
} from "./payableMileage";


const NO_ROOM_MESSAGE =
  "Your phone is out of space, so this recap is not saved to send later. Keep this page open, free up some space, then tap Submit again.";

const samePhotos = (a: DraftPhoto[] = [], b: DraftPhoto[] = []): boolean => {
  const list = (photos: DraftPhoto[]) =>
    JSON.stringify(photos.map((p) => [p.id, p.blobName, p.category]));
  return list(a) === list(b);
};

export type ReBucketPhotoOutcome = {
  changed: boolean;
  photos: Photo[];
  receiptReads: Record<string, ReceiptReadResult>;
  movedOutOfReceipt: boolean;
  movedIntoReceipt: boolean;
  targetBucket: PhotoBucket | null;
};

/**
 * Pure photo re-bucketing transition for multi-bucket check-in recaps.
 * Reassigns a photo's `category` without re-uploading, drops stale bucket-scoped
 * advisories, and clears stale receipt OCR / `multipleReceiptsCount` blockers
 * whenever a photo moves out of an expense/receipt bucket.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function reBucketPhotoState(args: {
  photos: readonly Photo[];
  receiptReads: Readonly<Record<string, ReceiptReadResult>>;
  buckets: readonly PhotoBucket[];
  photoId: string;
  targetBucketIdOrName: string;
}): ReBucketPhotoOutcome {
  const { photos, receiptReads, buckets, photoId, targetBucketIdOrName } = args;
  const trimmed = targetBucketIdOrName.trim();
  const targetBucket =
    buckets.find((b) => b.id === trimmed) ??
    buckets.find((b) => b.name.trim().toLowerCase() === trimmed.toLowerCase()) ??
    null;
  const current = photos.find((p) => p.id === photoId);
  if (!targetBucket || !current || current.category === targetBucket.id) {
    return {
      changed: false,
      photos: [...photos],
      receiptReads: { ...receiptReads },
      movedOutOfReceipt: false,
      movedIntoReceipt: false,
      targetBucket,
    };
  }
  const sourceBucket = buckets.find((b) => b.id === current.category) ?? null;
  const wasReceipt = isExpenseReceiptBucket(sourceBucket?.name);
  const isTargetReceipt = isExpenseReceiptBucket(targetBucket.name);

  const nextPhotos = photos.map((ph): Photo => {
    if (ph.id !== photoId) return ph;
    const updated: Photo = {
      ...ph,
      category: targetBucket.id,
      check: undefined,
    };
    if (!isTargetReceipt) {
      delete updated.multipleReceiptsCount;
    }
    return updated;
  });

  const nextReceiptReads: Record<string, ReceiptReadResult> = { ...receiptReads };
  if (!isTargetReceipt && photoId in nextReceiptReads) {
    delete nextReceiptReads[photoId];
  }

  return {
    changed: true,
    photos: nextPhotos,
    receiptReads: nextReceiptReads,
    movedOutOfReceipt: wasReceipt && !isTargetReceipt,
    movedIntoReceipt: !wasReceipt && isTargetReceipt,
    targetBucket,
  };
}

export default function RecapForm({
  code,
  token,
  template,
  coBrands = null,
  photoBuckets,
  storeIdentity = null,
  storeNumberAsk = null,
  accent,
  brandName,
  eventDate,
  eventAddress = null,
  eventName = null,
  programName = null,
  forceNew = false,
  recapOnly = false,
  shiftLabel,
  payableMiles = null,
  serverDraft = null,
  photosOnly = false,
  onCancel,
  onSubmitted,
  onQueued,
  onDraftAdopted,
  syncIndicator = null,
}: {
  code: string;
  token: string;
  template: Template | null;
  coBrands?: CoBrandOptions | null;
  photoBuckets?: PhotoBucket[];
  storeIdentity?: StoreIdentity | null;
  storeNumberAsk?: StoreNumberAsk | null;
  accent: string;
  brandName: string;
  eventDate?: string | null;
  eventAddress?: string | null;
  eventName?: string | null;
  programName?: string | null;
  forceNew?: boolean;
  /** The link files a new recap every time. */
  recapOnly?: boolean;
  shiftLabel?: string;
  /** When set, pre-fills the Mileage field from the itinerary (editable for detours). */
  payableMiles?: number | null;
  /** Server copy for this scope. A cleared browser restores from here. */
  serverDraft?: RecapDraft | null;
  /** Unbranded photos-only check-in: render strictly photo upload + Save photos. */
  photosOnly?: boolean;
  onCancel: () => void;
  onSubmitted: () => Promise<void>;
  onQueued: () => void;
  /** Called after an earlier session's draft was copied under this one; the
   *  parent remounts the form so it opens with those answers and photos. */
  onDraftAdopted?: () => void;
  /** Compact sync/offline-queue status pill docked inside recap-sticky-top. */
  syncIndicator?: ReactNode;
}) {
  const [lang] = useFieldLocale();
  const isPhotosOnly = Boolean(photosOnly);
  // Prefill the brand into an "Event Name" field. Spark already knows the
  // brand, and every Total Wireless recap wants the same answer — making the
  // BA type it on a phone keyboard is pure friction, and hand-typing is how
  // you end up with "total wirless" in a client report. Still editable.
  //
  // Matched on the field NAME, so a template using different wording simply
  // doesn't prefill and the BA types it exactly as before — the same
  // name-matching approach the recap metrics use, but here a miss is
  // harmless rather than a wrong number.
  // A restored draft wins over the brand prefill: if the BA edited Event Name
  // before the tab was discarded, their wording is the answer, not ours.
  const draftScope: DraftScope = forceNew ? "additional" : "shift";
  const [opened] = useState(() =>
    openRecapDraft(code, token, draftScope, asRecapDraft(serverDraft)),
  );
  const { submitKey } = opened;
  const restored = useRef<RecapDraft | null>(opened.draft);

  // Answers this phone kept from ANOTHER session on this link — a BA who lost
  // the page and identified again gets a new session and an empty form.
  // Offered, not applied: it might be a different shift's leftovers.
  const [otherDraft, setOtherDraft] = useState<OtherSessionDraft | null>(() =>
    draftScope === "shift" && !draftHasAnswers(restored.current)
      ? findOtherSessionDraft(code, token)
      : null,
  );
  const [adopting, setAdopting] = useState(false);
  const restoredOnOpen = useRef(!opened.asSent && draftHasAnswers(restored.current));

  const [values, setValues] = useState<Record<string, string | string[]>>(() => {
    const seed: Record<string, string | string[]> = {};
    if (brandName) {
      for (const section of template?.sections ?? []) {
        for (const f of section.fields) {
          if (f.name.trim().toLowerCase() === "event name" && !isPhotoType(f.type)) {
            seed[f.id] = brandName;
          }
        }
      }
    }
    // Feel Free payable miles — lock the Mileage field to the itinerary value.
    if (payableMiles != null && Number.isFinite(payableMiles)) {
      for (const section of template?.sections ?? []) {
        for (const f of section.fields) {
          if (isMileageCustomFieldName(f.name) && !isPhotoType(f.type)) {
            seed[f.id] = String(payableMiles);
          }
        }
      }
    }
    return { ...seed, ...(restored.current?.values ?? {}), ...(
      payableMiles != null && Number.isFinite(payableMiles)
        ? Object.fromEntries(
            (template?.sections ?? [])
              .flatMap((s) => s.fields)
              .filter((f) => isMileageCustomFieldName(f.name))
              .map((f) => [f.id, String(payableMiles)]),
          )
        : {}
    ) };
  });
  const [photos, setPhotos] = useState<Photo[]>([]);
  const photosRef = useRef<Photo[]>([]);
  photosRef.current = photos;
  const createdObjectUrlsRef = useRef<Set<string>>(new Set());
  const createTrackedObjectUrl = useCallback((blob: Blob): string => {
    const url = URL.createObjectURL(blob);
    createdObjectUrlsRef.current.add(url);
    return url;
  }, []);
  const revokeTrackedObjectUrl = useCallback((url: string | null | undefined) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    createdObjectUrlsRef.current.delete(url);
  }, []);
  useEffect(() => {
    const urls = createdObjectUrlsRef.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);
  const [samples, setSamples] = useState<Record<string, string>>(
    () => restored.current?.samples ?? {},
  );
  const [productSales, setProductSales] = useState<Record<string, string>>(
    () => restored.current?.productSales ?? {},
  );
  const [engagements, setEngagements] = useState(
    () => restored.current?.engagements ?? "",
  );
  const [usedCorpoCard, setUsedCorpoCard] = useState<boolean | null>(() => {
    if (isPhotosOnly) return false;
    return restored.current?.usedCorpoCard === true ||
      restored.current?.usedCorpoCard === false
      ? restored.current.usedCorpoCard
      : null;
  });
  const [store, setStore] = useState<StoreIdentityDraft>(
    () =>
      restored.current?.store ?? {
        name: storeIdentity?.name ?? "",
        number: storeIdentity?.number ?? storeNumberAsk?.number ?? "",
        noNumber: false,
      },
  );
  const [savedAt, setSavedAt] = useState<number | null>(
    () => restored.current?.savedAt ?? null,
  );
  const [draftSavedFlash, setDraftSavedFlash] = useState(false);
  const draftFlashTimerRef = useRef<number | null>(null);
  const [activeSectionTarget, setActiveSectionTarget] = useState<string | null>(null);
  useEffect(() => {
    return () => {
      if (draftFlashTimerRef.current != null) {
        window.clearTimeout(draftFlashTimerRef.current);
      }
    };
  }, []);
  const coBrand = useCoBrandRecap(coBrands, restored.current?.coBrands ?? null);
  const perBrandSections = useMemo(
    () => new Set((template?.coBrandSections ?? []).map((n) => n.trim().toLowerCase())),
    [template],
  );
  const [busy, setBusy] = useState(false);
  const [submitPhase, setSubmitPhase] = useState<ActionPhase>("idle");
  const [err, setErr] = useState<string | null>(null);
  // The answer check that runs on Submit. `checkedAnswers` remembers the
  // answers it last saw, so the same answers are never held twice: a second
  // tap on Submit, or "Submit as is", files them.
  const [checkItems, setCheckItems] = useState<RecapCheckItem[]>([]);
  // Notes the ambassador marked "This is correct" (recapCheckKey). Sent with
  // the recap so the reviewer sees "BA confirmed: …".
  const [checkConfirmed, setCheckConfirmed] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const toggleCheckConfirmed = (key: string) =>
    setCheckConfirmed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const [checking, setChecking] = useState(false);
  const checkedAnswers = useRef<string | null>(null);
  const checkRuns = useRef(0);
  const libraryRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const photoSeq = useRef(0);
  const photosRestored = useRef(false);
  const [photoWarnings, setPhotoWarnings] = useState<
    Record<string, PhotoQualityWarning & { name: string }>
  >({});
  const photoHashes = useRef(new Map<string, string>());
  // Deferred (post-upload) SHA-256 digests, keyed by photo id. The digest
  // used to be awaited before the PUT could start; now it lands when it
  // lands and submit merges it from this ref.
  const shaByPhotoId = useRef(new Map<string, string>());
  const shaPending = useRef(new Map<string, Promise<void>>());
  const shaOf = (p: Photo): string | undefined =>
    p.sha256 ?? shaByPhotoId.current.get(p.id);

  // Mileage step → RecapForm can race: lock miles into required field values
  // whenever the itinerary claim arrives (or updates).
  useEffect(() => {
    if (payableMiles == null || !Number.isFinite(payableMiles)) return;
    const miles = String(payableMiles);
    setValues((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const section of template?.sections ?? []) {
        for (const f of section.fields) {
          if (!isMileageCustomFieldName(f.name) || isPhotoType(f.type)) continue;
          const cur = next[f.id];
          const empty =
            cur == null ||
            (Array.isArray(cur) ? cur.length === 0 : String(cur).trim() === "");
          // Only fill when empty — don't clobber a detour bump the BA typed.
          if (empty) {
            next[f.id] = miles;
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
  }, [payableMiles, template]);

  const uploadingCount = photos.filter((p) => p.state === "uploading").length;
  const uploadProgress = computeUploadProgress(photos);
  const failedCount = photos.filter((p) => p.state === "failed").length;
  const offlineQueuedCount = photos.filter(
    (p) => p.state === "failed" && Boolean(p.failedOffline) && !p.unrecoverable,
  ).length;
  const doneCount = photos.filter((p) => p.state === "done").length;
  const [stallTick, setStallTick] = useState(0);
  const [isOffline, setIsOffline] = useState(() => isNavigatorOffline());
  const resumeOfflineUploadsRef = useRef<() => void>(() => {});
  const pauseAutoRetriesRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onOffline = () => {
      setIsOffline(true);
      pauseAutoRetriesRef.current();
    };
    const onOnline = () => {
      setIsOffline(false);
      resumeOfflineUploadsRef.current();
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);
  useEffect(() => {
    if (uploadingCount <= 0) return;
    const id = window.setInterval(() => setStallTick((n) => n + 1), 5_000);
    return () => window.clearInterval(id);
  }, [uploadingCount]);
  const stalledCount = stalledUploadingCount(
    photos.map((p) => ({
      id: p.id,
      state: p.state,
      startedAt: p.uploadStartedAt ?? null,
    })),
  );
  void stallTick;
  const stallCopy = uploadStallMessage(stalledCount, failedCount);
  // Store Wi-Fi / one bar keeps navigator.onLine true while every request
  // stalls, so all-photos-timed-out counts as offline and queues the recap.
  // So does a photo service that is busy or down: the photos can wait here.
  const allFailedOffline =
    failedCount > 0 &&
    photos.every(
      (p) =>
        p.state === "failed" &&
        (p.failedOffline ||
          (!p.unrecoverable && retryableUploadFailure(false, p.failReason ?? ""))),
    );

  const hasPhotoField = useMemo(
    () => (template?.sections ?? []).some((s) => s.fields.some((f) => isPhotoType(f.type))),
    [template],
  );
  const templateFields = useMemo(
    () => (template?.sections ?? []).flatMap((s) => s.fields),
    [template],
  );
  const hasProductsSampledMultiselect = useMemo(
    () => templateFields.some((f) => isProductsSampledMultiselect(f)),
    [templateFields],
  );
  const hasDropOffLocations = useMemo(
    () => templateFields.some((f) => isDropOffLocationsField(f)),
    [templateFields],
  );
  // Torch (and most retail templates) already ask "total number of consumers
  // sampled". That IS Spark's engagements metric — don't make the BA type it
  // again in the native Total engagements box.
  const hideEngagementsInput = templateHasConsumersSampledField(templateFields);
  // Labelled buckets replace the single generic grid outright. They also beat
  // `hasPhotoField`: that flag HIDES the grid whenever the template carries an
  // image field, which is how adding template fields produces prompts instead
  // of buckets. Buckets are explicit brand config, so they win.
  const buckets = photoBuckets ?? [];
  // Product spend typed → a receipt photo is required (the API enforces it
  // too). Null when there's no spend or this brand has no receipt bucket.
  const receiptNeed = spendNeedingReceipt(templateFields, values, buckets);
  const receiptMissing =
    receiptNeed != null &&
    !photos.some(
      (p) => p.category === receiptNeed.bucket.id && p.state !== "failed" && !p.unrecoverable,
    );
  // Photos with no bucket. For every brand without buckets that is all of
  // them, so the generic grid and any image-type template field behave exactly
  // as they did before buckets existed.
  const loosePhotos = photos.filter((p) => p.category === null);

  const setVal = (id: string, v: string | string[]) => setValues((p) => ({ ...p, [id]: v }));

  // "Fill from photo": numbers read off a tally photo, waiting next to their
  // boxes. A number is only in the form once the ambassador taps Use (or
  // Use all); nothing here is submitted or saved with the draft.
  const [tallyFields, setTallyFields] = useState<Record<string, string>>({});
  const [tallyProducts, setTallyProducts] = useState<Record<string, string>>({});
  // Quick-fill tools (Voice recap + Tally scan) stay collapsed into a 1-row
  // strip by default so Section 1 starts above the fold on mobile phones.
  const [activeQuickFill, setActiveQuickFill] = useState<"voice" | "tally" | null>(null);
  const [mountedQuickFill, setMountedQuickFill] = useState<{ voice: boolean; tally: boolean }>({
    voice: false,
    tally: false,
  });
  const toggleQuickFill = (panel: "voice" | "tally") => {
    setMountedQuickFill((prev) => (prev[panel] ? prev : { ...prev, [panel]: true }));
    setActiveQuickFill((cur) => (cur === panel ? null : panel));
  };
  const showProductGrid = Boolean(
    template?.productSamples &&
      (template?.products.length ?? 0) > 0 &&
      !hasProductsSampledMultiselect &&
      !hasDropOffLocations,
  );
  // Number boxes on screen now, in form order.
  const tallyFieldIds = templateFields
    .filter(
      (f) =>
        isTallyNumberType(f.type) &&
        !isMileageCustomFieldName(f.name) &&
        isFieldShown(f, values),
    )
    .map((f) => f.id);
  const tallyFieldShown = shownProposals(tallyFields, tallyFieldIds, values);
  const tallyProductShown = showProductGrid
    ? shownProposals(
        tallyProducts,
        (template?.products ?? []).map((p) => p.id),
        samples,
      )
    : {};
  const tallyPending =
    Object.keys(tallyFieldShown).length + Object.keys(tallyProductShown).length;
  const dropTally = (
    set: typeof setTallyFields,
    id: string,
  ) =>
    set((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  const onTallyProposals = (result: TallyProposals) => {
    setTallyFields(result.ok ? result.fields : {});
    setTallyProducts(result.ok ? result.products : {});
  };
  const acceptAllTally = () => {
    setValues((prev) => ({ ...prev, ...tallyFieldShown }));
    setSamples((prev) => ({ ...prev, ...tallyProductShown }));
    setTallyFields({});
    setTallyProducts({});
  };

  // Background receipt OCR + pre-submit mismatch/duplicate advisories,
  // triggered automatically when a photo lands in an expense/receipt bucket.
  const [receiptReads, setReceiptReads] = useState<Record<string, ReceiptReadResult>>({});
  const receiptReadsRef = useRef<Record<string, ReceiptReadResult>>({});
  receiptReadsRef.current = receiptReads;
  const receiptReadPending = useRef<Map<string, Promise<void>>>(new Map());
  const [receiptReadingIds, setReceiptReadingIds] = useState<Set<string>>(() => new Set());
  const [dismissedReceiptSig, setDismissedReceiptSig] = useState<string | null>(null);
  const [dismissedReceiptAdvisories, setDismissedReceiptAdvisories] = useState<Set<string>>(
    () => new Set(),
  );
  const blockedReceiptPhotoIds = useMemo(
    () => multipleReceiptPhotoIds(photos, receiptReads),
    [photos, receiptReads],
  );
  const multiReceiptBlock = useMemo(
    () => multipleReceiptSubmitBlock(photos, receiptReads),
    [photos, receiptReads],
  );
  const storeRef = useRef(store);
  storeRef.current = store;
  const primarySpendFieldId = useMemo(() => {
    const found = templateFields.find((f) => {
      const isLong =
        f.type.includes("long") ||
        f.type.includes("area") ||
        f.type.includes("paragraph");
      return (
        !isLong &&
        !isPhotoType(f.type) &&
        isSpendAmountField(f) &&
        !isMileageCustomFieldName(f.name) &&
        isFieldShown(f, values)
      );
    });
    return found?.id ?? null;
  }, [templateFields, values]);
  const receiptCombinedProposal = useMemo(
    () =>
      combineReceiptProposals(
        photos
          .filter((p) => p.state === "done" && receiptReads[p.id])
          .map((p) => ({ photoId: p.id, result: receiptReads[p.id] })),
      ),
    [photos, receiptReads],
  );
  const receiptSpendShown =
    primarySpendFieldId != null
      ? shownReceiptProposal({
          proposal: receiptCombinedProposal,
          currentValue: values[primarySpendFieldId],
          dismissedSignature: dismissedReceiptSig,
        })
      : null;
  const dismissReceiptAdvisory = (key: string) =>
    setDismissedReceiptAdvisories((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });

  // Voice recap: answers filled from what the BA said. Only empty boxes are
  // filled; a box the BA already answered becomes a conflict they can
  // Replace. The marker under a box shows while it still holds the voice
  // answer, and goes away as soon as the BA edits it.
  const [voiceFilled, setVoiceFilled] = useState<Record<string, Answer>>({});
  const [voiceProducts, setVoiceProducts] = useState<Record<string, string>>({});
  const [voiceCheck, setVoiceCheck] = useState<Set<string>>(() => new Set());
  const [voiceConflicts, setVoiceConflicts] = useState<VoiceConflict[]>([]);
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const samplesRef = useRef(samples);
  samplesRef.current = samples;
  const onVoiceDraft = (draft: VoiceDraftResult) => {
    const merged = mergeVoiceDraft({
      values: valuesRef.current,
      samples: samplesRef.current,
      draft,
      fields: templateFields,
      products: template?.products ?? [],
    });
    valuesRef.current = merged.values;
    samplesRef.current = merged.samples;
    setValues(merged.values);
    setSamples(merged.samples);
    setVoiceFilled((prev) => ({ ...prev, ...merged.filledFields }));
    setVoiceProducts((prev) => ({ ...prev, ...merged.filledProducts }));
    setVoiceCheck((prev) => {
      const next = new Set(prev);
      for (const id of Object.keys(merged.filledFields)) next.delete(id);
      for (const id of merged.checkFields) next.add(id);
      return next;
    });
    setVoiceConflicts(merged.conflicts);
    return {
      filled:
        Object.keys(merged.filledFields).length + Object.keys(merged.filledProducts).length,
      conflicts: merged.conflicts.length,
    };
  };
  const onVoiceTextOnly = (words: string) => {
    const fills = notesFallback(words, templateFields);
    if (fills.length === 0) return false;
    return onVoiceDraft({ available: true, reason: "", values: fills, productSamples: [] }).filled > 0;
  };
  const dropVoiceConflict = (conflict: VoiceConflict) =>
    setVoiceConflicts((prev) =>
      prev.filter((c) => !(c.kind === conflict.kind && c.id === conflict.id)),
    );
  const replaceWithVoice = (conflict: VoiceConflict) => {
    const replaced = mergeVoiceDraft({
      values: valuesRef.current,
      samples: samplesRef.current,
      draft:
        conflict.kind === "field"
          ? {
              values: [{ fieldId: conflict.id, value: conflict.proposed, confidence: "high" }],
              productSamples: [],
            }
          : {
              values: [],
              productSamples: [
                { productId: conflict.id, value: String(conflict.proposed), confidence: "high" },
              ],
            },
      fields: templateFields,
      products: template?.products ?? [],
      replaceIds: new Set([
        conflict.kind === "field" ? conflict.id : productReplaceKey(conflict.id),
      ]),
    });
    setValues(replaced.values);
    setSamples(replaced.samples);
    setVoiceFilled((prev) => ({ ...prev, ...replaced.filledFields }));
    setVoiceProducts((prev) => ({ ...prev, ...replaced.filledProducts }));
    dropVoiceConflict(conflict);
  };
  const voiceMark = (id: string) =>
    voiceFilled[id] !== undefined && sameAnswer(values[id], voiceFilled[id]) ? (
      <Suspense fallback={null}>
        <VoiceFilledMark check={voiceCheck.has(id)} />
      </Suspense>
    ) : null;
  const voiceProductMark = (id: string) =>
    voiceProducts[id] !== undefined && sameAnswer(samples[id], voiceProducts[id]) ? (
      <Suspense fallback={null}>
        <VoiceFilledMark check={false} />
      </Suspense>
    ) : null;
  const voiceConflictFor = (kind: VoiceConflict["kind"], id: string) => {
    const conflict = voiceConflicts.find((c) => c.kind === kind && c.id === id);
    return conflict ? (
      <Suspense fallback={null}>
        <VoiceConflictRow
          proposed={conflict.proposed}
          onReplace={() => replaceWithVoice(conflict)}
          onKeep={() => dropVoiceConflict(conflict)}
        />
      </Suspense>
    ) : null;
  };

  // Set once the recap is filed, so a late upload can't write a fresh draft
  // for a recap that's already in.
  const submittedRef = useRef(false);
  const leaveBehindArmed = useRef(false);
  const inFlightSubmitRef = useRef(false);

  const draftSnapshot = useCallback((): RecapDraft => {
    const snapshot: RecapDraft = {
      v: 1,
      savedAt: Date.now(),
      submitKey,
      ...(opened.filed ? { filed: true } : {}),
      values,
      samples,
      ...(Object.keys(productSales).length > 0 ? { productSales } : {}),
      engagements,
      usedCorpoCard,
      // A number Spark filled in is not an answer yet.
      ...(storeIdentity || (storeNumberAsk && store.number !== storeNumberAsk.number)
        ? { store }
        : {}),
      ...(coBrands
        ? {
            coBrands: {
              enabled: coBrand.enabled,
              selected: coBrand.selected,
              values: coBrand.values,
              samples: coBrand.samples,
            },
          }
        : {}),
    };
    if (photosRestored.current) {
      snapshot.photos = photosRef.current
        .filter((p) => !p.unrecoverable)
        .map(draftPhotoOf);
    }
    return snapshot;
  }, [
    opened,
    submitKey,
    values,
    samples,
    productSales,
    engagements,
    usedCorpoCard,
    storeIdentity,
    storeNumberAsk,
    store,
    coBrands,
    coBrand.enabled,
    coBrand.selected,
    coBrand.values,
    coBrand.samples,
  ]);

  const persistDraft = useCallback(
    (keepalive = false): boolean => {
      if (submittedRef.current) return false;
      const snapshot = draftSnapshot();
      // Looking at a sent recap is not a change to it.
      if (
        opened.asSent &&
        opened.draft &&
        !readDraft(code, token, draftScope) &&
        sameAnswers(snapshot, opened.draft) &&
        (!snapshot.photos || samePhotos(snapshot.photos, opened.draft.photos))
      ) {
        return true;
      }
      const at = writeDraft(code, token, snapshot, draftScope);
      if (at) setSavedAt(at);
      const saved = readDraft(code, token, draftScope);
      if (!saved) return Boolean(at);
      const req = buildRecapDraftRequest({
        code,
        session: token,
        scope: draftScope,
        draft: photosRestored.current ? saved : { ...saved, photos: undefined },
        templateId: template?.id,
      });
      if (!photosRestored.current) {
        delete (req.body.draft as { photos?: unknown }).photos;
      }
      void fetch(`${apiOrigin()}${req.path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req.body),
        keepalive,
      }).catch(() => {
        /* the device copy already landed */
      });
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- photos triggers debounced draft sync via persistDraft
    [code, token, template?.id, draftScope, opened, draftSnapshot, photos],
  );

  useEffect(() => {
    const t = window.setTimeout(() => persistDraft(false), 500);
    return () => window.clearTimeout(t);
  }, [persistDraft]);

  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden") persistDraft(true);
    };
    const onHide = () => persistDraft(true);
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", onHide);
    };
  }, [persistDraft]);
  const retryTimers = useRef(new Map<string, number>());
  const autoRetriesUsed = useRef(new Map<string, number>());
  useEffect(() => {
    const timers = retryTimers.current;
    return () => {
      for (const t of timers.values()) window.clearTimeout(t);
    };
  }, []);
  const cancelAutoRetry = (id: string) => {
    const t = retryTimers.current.get(id);
    if (t) window.clearTimeout(t);
    retryTimers.current.delete(id);
  };

  const patchPhoto = (id: string, patch: Partial<Photo>) =>
    setPhotos((p) => p.map((ph) => (ph.id === id ? { ...ph, ...patch } : ph)));

  const keepPhotoCheck = (id: string) => {
    setPhotos((current) =>
      current.map((photo) =>
        photo.id === id && photo.check ? { ...photo, check: { ...photo.check, dismissed: true } } : photo,
      ),
    );
  };

  // Classify after the compressed copy exists. The upload is not waiting on this.
  const runPhotoCheck = (id: string, file: File) => {
    if (!token || !file.type.startsWith("image/")) return;
    const rawCategory = photosRef.current.find((photo) => photo.id === id)?.category ?? null;
    const category = isCoBrandPhotoCategory(rawCategory) ? null : rawCategory;
    const bucketName = (photoBuckets ?? []).find((bucket) => bucket.id === category)?.name ?? null;
    void requestPhotoCheck({
      origin: apiOrigin(),
      code,
      session: token,
      file,
      contentType: file.type || "image/jpeg",
      category,
    }).then((result) => {
      const advisory = advisoryFromPhotoCheck(result, bucketName);
      // Merge inside the updater so a concurrent shelf-coach result is not
      // overwritten by a stale photosRef read outside setState.
      setPhotos((current) => {
        const photo = current.find((ph) => ph.id === id);
        if (!photo) return current;
        const existing = photo.check;
        const merged = mergePhotoAdvisories(
          { kind: advisory.kind, message: advisory.message },
          existing?.kind === "warn" || existing?.kind === "ok"
            ? { kind: existing.kind, message: existing.message }
            : null,
        );
        if (!merged) return current;
        return current.map((ph) =>
          ph.id === id
            ? {
                ...ph,
                check: {
                  kind: merged.kind,
                  message: merged.message,
                  dismissed: false,
                },
              }
            : ph,
        );
      });
    });
  };

  // Real-time vision coach for shelf/stock/cooler AND table/setup/footprint photos. Never blocks.
  const runShelfCoach = (id: string, file: File) => {
    if (!token || !file.type.startsWith("image/")) return;
    const photo = photosRef.current.find((ph) => ph.id === id);
    if (!photo) return;
    const bucketName =
      photo.category != null
        ? (photoBuckets ?? []).find((b) => b.id === photo.category)?.name ?? null
        : (photoBuckets ?? []).length === 0
          ? templateFields.find(
              (f) => isPhotoType(f.type) && coachModeForBucket(f.name) != null,
            )?.name ?? null
          : null;
    const coachMode = coachModeForBucket(bucketName);
    if (!coachMode) return;

    void requestShelfCoach({
      origin: apiOrigin(),
      code,
      session: token,
      file,
      contentType: file.type || "image/jpeg",
      mode: coachMode,
      bucketName,
    }).then((result) => {
      const shelf = advisoryFromShelfCoach(result);
      if (shelf.kind === "unavailable") return;
      setPhotos((current) => {
        const existingPhoto = current.find((ph) => ph.id === id);
        if (!existingPhoto) return current;
        const existing = existingPhoto.check;
        const merged = mergePhotoAdvisories(
          existing
            ? {
                kind: existing.kind === "pending" ? "ok" : existing.kind,
                message: existing.message,
              }
            : null,
          shelf,
        );
        if (!merged) return current;
        return current.map((ph) =>
          ph.id === id
            ? {
                ...ph,
                check: {
                  kind: merged.kind,
                  message: merged.message,
                  dismissed: false,
                },
              }
            : ph,
        );
      });
    });
  };

  const runReceiptRead = (
    id: string,
    file: File,
    shaTask: Promise<void>,
    blobName?: string | null,
  ) => {
    if (!token || !file.type.startsWith("image/") || submittedRef.current) return;
    const photo = photosRef.current.find((ph) => ph.id === id);
    if (!photo) return;
    const bucketName =
      photo.category != null
        ? (photoBuckets ?? []).find((b) => b.id === photo.category)?.name ?? null
        : null;
    const isReceipt =
      photo.category != null
        ? isExpenseReceiptBucket(bucketName)
        : (photoBuckets ?? []).length === 0 &&
          templateFields.some((f) => isPhotoType(f.type) && isExpenseReceiptBucket(f.name));
    if (!isReceipt) return;

    setReceiptReadingIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    const task = (async () => {
      try {
        await shaTask;
        if (!photosRef.current.some((ph) => ph.id === id) || submittedRef.current) return;
        const curStore = storeRef.current;
        const storeName = curStore.name.trim();
        const storeNumber = curStore.noNumber
          ? ""
          : curStore.number.trim().replace(/^#\s*/, "");
        const resolvedBlob =
          blobName ?? photosRef.current.find((ph) => ph.id === id)?.blobName ?? null;
        const result = await requestReceiptRead({
          origin: apiOrigin(),
          code,
          session: token,
          file,
          contentType: file.type || "image/jpeg",
          sha256: shaByPhotoId.current.get(id) ?? photo.sha256,
          blobName: resolvedBlob,
          storeName,
          storeNumber,
        });
        const latestPhoto = photosRef.current.find((ph) => ph.id === id);
        if (!latestPhoto || submittedRef.current) return;
        const latestBucketName =
          latestPhoto.category != null
            ? (photoBuckets ?? []).find((b) => b.id === latestPhoto.category)?.name ?? null
            : null;
        const stillReceipt =
          latestPhoto.category != null
            ? isExpenseReceiptBucket(latestBucketName)
            : (photoBuckets ?? []).length === 0 &&
              templateFields.some((f) => isPhotoType(f.type) && isExpenseReceiptBucket(f.name));
        if (!stillReceipt) return;
        receiptReadsRef.current = { ...receiptReadsRef.current, [id]: result };
        setReceiptReads((prev) => ({ ...prev, [id]: result }));
        const multiCount = multipleReceiptsCountOf(result);
        if (multiCount != null) {
          patchPhoto(id, { multipleReceiptsCount: multiCount });
        }
      } finally {
        setReceiptReadingIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    })();
    receiptReadPending.current.set(id, task);
    void task.finally(() => {
      if (receiptReadPending.current.get(id) === task) {
        receiptReadPending.current.delete(id);
      }
    });
  };

  // Advisory work that must never delay the PUT: SHA-256 (full-file digest),
  // the tile thumbnail, and the server photo check. All of it runs after the
  // upload has landed and patches the photo when it finishes — warnings and
  // digests merge in whenever they arrive, and nothing here can reject.
  const runDeferredPhotoChecks = (
    id: string,
    file: File,
    blobName?: string | null,
  ) => {
    if (!file.type.startsWith("image/") || submittedRef.current) return;
    if (!photosRef.current.some((ph) => ph.id === id)) return;
    const shaTask = (async () => {
      const digest = await sha256Hex(file).catch(() => "");
      if (!digest) return;
      shaByPhotoId.current.set(id, digest);
      patchPhoto(id, { sha256: digest });
    })();
    shaPending.current.set(id, shaTask);
    void shaTask.finally(() => {
      if (shaPending.current.get(id) === shaTask) shaPending.current.delete(id);
    });
    void (async () => {
      const thumb = await makeThumbnail(file).catch(() => null);
      if (!thumb || thumb === file) return;
      if (!photosRef.current.some((ph) => ph.id === id)) return;
      setPhotos((p) =>
        p.map((ph) => {
          if (ph.id !== id) return ph;
          if (ph.previewUrl) revokeTrackedObjectUrl(ph.previewUrl);
          return { ...ph, previewUrl: createTrackedObjectUrl(thumb) };
        }),
      );
      if (!submittedRef.current) void saveDraftPhotoFile(code, token, id, thumb);
    })();
    runPhotoCheck(id, file);
    runShelfCoach(id, file);
    runReceiptRead(id, file, shaTask, blobName);
  };

  // Compress once — a raw iPhone shot is 3-5MB and a BA may file dozens from a
  // parking lot on LTE. The compressed copy becomes the photo's file (retries
  // reuse it) and is what's kept on the device for a reload; the original
  // never goes to IndexedDB, it's the big write a killed tab leaves half-done.
  // Only compression stays on the critical path (the PUT needs those bytes);
  // digest / thumbnail / photo-check moved to runDeferredPhotoChecks.
  const prepareOne = (id: string, original: File) =>
    photoPrep(async () => {
      const file = await compressImage(original);
      setPhotos((p) =>
        p.map((ph) => (ph.id === id ? { ...ph, file, prepared: true } : ph)),
      );
      if (file.type.startsWith("image/") && !submittedRef.current) {
        void saveDraftPhotoFile(code, token, id, file);
      }
      return { file };
    });

  // Upload one photo, keyed by its stable id.
  const uploadOne = async (id: string, original: File, alreadyPrepared = false) => {
    try {
      const readCheck = await ensureFileReadableWithRetry(
        original,
        fileIsReadable,
        materializePickedFile,
      );
      if (!photosRef.current.some((ph) => ph.id === id)) return;
      if (!readCheck.ok) {
        cancelAutoRetry(id);
        patchPhoto(id, {
          state: "failed",
          failReason: UNREADABLE_PHOTO_MESSAGE,
          failedOffline: false,
          unrecoverable: true,
          autoRetry: false,
        });
        if (!isNavigatorOffline()) {
          reportFieldIssue({
            origin: apiOrigin(),
            code,
            kind: "photo_upload_failed",
            detail: `file_unreadable (${readCheck.file.size}B ${readCheck.file.type || "unknown"})`,
            session: token,
          });
        }
        void deleteDraftPhotoFiles(code, token, [id]);
        return;
      }
      const readableOriginal = readCheck.file;
      if (readCheck.recovered && readableOriginal !== original) {
        patchPhoto(id, { file: readableOriginal });
      }
      const { file } = alreadyPrepared
        ? { file: readableOriginal }
        : await prepareOne(id, readableOriginal);
      if (!photosRef.current.some((ph) => ph.id === id)) return;
      // Short-circuit immediately when offline: stage bytes straight into the
      // IndexedDB offline queue instead of burning 3×20s fetch timeouts.
      if (isNavigatorOffline()) {
        cancelAutoRetry(id);
        await stageOfflinePhotoFile(id, file);
        if (!submittedRef.current) {
          void saveDraftPhotoFile(code, token, id, file);
        }
        patchPhoto(id, {
          file,
          prepared: true,
          state: "failed",
          failReason: OFFLINE_QUEUED_PHOTO_MESSAGE,
          failedOffline: true,
          autoRetry: false,
        });
        return;
      }
      const uploaded = await photoUploads(async () => {
        // Removed while it waited for a slot — don't spend the upload.
        if (!photosRef.current.some((ph) => ph.id === id)) return null;
        patchPhoto(id, { sending: true });
        return putCheckinPhoto({ code, token, file, apiOrigin: apiOrigin() });
      });
      if (!uploaded) return;
      autoRetriesUsed.current.delete(id);
      patchPhoto(id, {
        file,
        blobName: uploaded.blobName,
        state: "done",
        sending: false,
        failReason: null,
        failedOffline: false,
        autoRetry: false,
      });
      // Uploaded: a reload only needs the blob name and a preview now.
      // Digest / thumbnail / advisory check run from here, off the upload
      // path — the tile is already "done" before any of them start.
      if (photosRef.current.some((ph) => ph.id === id) && !submittedRef.current) {
        if (file.type.startsWith("image/")) {
          runDeferredPhotoChecks(id, file, uploaded.blobName);
        } else {
          void deleteDraftPhotoFiles(code, token, [id]);
        }
      }
    } catch (error) {
      const offlineNow = isNavigatorOffline();
      const failedOffline = offlineNow || isOfflineClockFailure({ error });
      // Three photos at once split a weak signal three ways and none gets
      // through in time. From here on they go one by one.
      if (error instanceof PhotoUploadTimeoutError && !offlineNow) photoUploads.limitTo(1);
      if (failedOffline) {
        const latest = photosRef.current.find((ph) => ph.id === id);
        if (latest) void stageOfflinePhotoFile(id, latest.file);
      }
      const failReason = offlineNow
        ? OFFLINE_QUEUED_PHOTO_MESSAGE
        : failedOffline
          ? NO_SIGNAL_PHOTO_MESSAGE
          : error instanceof Error && error.message.trim()
            ? error.message.trim()
            : "Upload failed — tap Retry.";
      const autoRetry =
        !offlineNow &&
        retryableUploadFailure(failedOffline, failReason) &&
        scheduleAutoRetry(id);
      patchPhoto(id, { state: "failed", sending: false, failReason, failedOffline, autoRetry });
      // Report whenever the browser believes it is online: GCS PUT TypeErrors
      // (CORS / ERR_UPLOAD_FILE_CHANGED / hostile store Wi-Fi) look like
      // offline TypeErrors to `isOfflineClockFailure`, so gating on `!failedOffline`
      // hid real upload failures from staff.
      if (!offlineNow) {
        reportFieldIssue({
          origin: apiOrigin(),
          code,
          kind: "photo_upload_failed",
          detail: getPhotoUploadDiagnostic(error, failReason),
          session: token,
        });
      }
    }
  };

  const scheduleAutoRetry = (id: string): boolean => {
    if (submittedRef.current) return false;
    // Pause auto-retry timers while offline; window "online" resumes automatically.
    if (isNavigatorOffline()) {
      cancelAutoRetry(id);
      return false;
    }
    const used = autoRetriesUsed.current.get(id) ?? 0;
    if (used >= AUTO_RETRY_DELAYS_MS.length) return false;
    autoRetriesUsed.current.set(id, used + 1);
    cancelAutoRetry(id);
    const timer = window.setTimeout(() => {
      retryTimers.current.delete(id);
      const ph = photosRef.current.find((p) => p.id === id);
      if (!ph || ph.state !== "failed" || ph.unrecoverable || submittedRef.current) return;
      if (isNavigatorOffline()) {
        patchPhoto(id, { autoRetry: false, failedOffline: true });
        return;
      }
      patchPhoto(id, {
        state: "uploading",
        uploadStartedAt: Date.now(),
        autoRetry: false,
      });
      void uploadOne(id, ph.file, Boolean(ph.prepared));
    }, AUTO_RETRY_DELAYS_MS[used]);
    retryTimers.current.set(id, timer);
    return true;
  };

  pauseAutoRetriesRef.current = () => {
    for (const id of [...retryTimers.current.keys()]) cancelAutoRetry(id);
    setPhotos((prev) =>
      prev.some((p) => p.autoRetry)
        ? prev.map((p) => (p.autoRetry ? { ...p, autoRetry: false } : p))
        : prev,
    );
  };

  resumeOfflineUploadsRef.current = () => {
    if (submittedRef.current || isNavigatorOffline()) return;
    const queued = photosRef.current.filter(
      (p) =>
        p.state === "failed" &&
        !p.unrecoverable &&
        (Boolean(p.failedOffline) ||
          retryableUploadFailure(Boolean(p.failedOffline), p.failReason ?? "")),
    );
    if (queued.length === 0) return;
    const ids = new Set(queued.map((p) => p.id));
    for (const id of ids) {
      cancelAutoRetry(id);
      autoRetriesUsed.current.delete(id);
    }
    setPhotos((prev) =>
      prev.map((ph) =>
        ids.has(ph.id)
          ? {
              ...ph,
              state: "uploading",
              uploadStartedAt: Date.now(),
              autoRetry: false,
            }
          : ph,
      ),
    );
    void Promise.all(
      queued.map((ph) => uploadOne(ph.id, ph.file, Boolean(ph.prepared))),
    );
  };

  // Advisory only: warn while the BA is still on site, never block the upload.
  // Runs concurrently per photo (it used to walk the batch one photo at a
  // time) and is launched after the uploads, so its CPU never delays a PUT.
  // Duplicate resolution stays deterministic: hashes may land in any order,
  // but the earliest photo in pick order keeps the hash and later copies warn.
  const assessPhotos = async (batch: Photo[]) => {
    const targets = batch.filter(
      (ph) => !ph.file.type.startsWith("video/") && ph.file.size > 0,
    );
    const hashed = await Promise.all(
      targets.map(async (ph) => {
        try {
          return { ph, hash: await photoAnalysis(() => quickPhotoHash(ph.file)) };
        } catch {
          return { ph, hash: null as string | null };
        }
      }),
    );
    const duplicates = new Set<string>();
    for (const { ph, hash } of hashed) {
      if (!hash) continue;
      const prior = photoHashes.current.get(hash);
      if (prior && prior !== ph.id) {
        duplicates.add(ph.id);
        if (photosRef.current.some((p) => p.id === ph.id)) {
          setPhotoWarnings((prev) => ({
            ...prev,
            [ph.id]: {
              photoId: ph.id,
              kind: "duplicate" as const,
              message: qualityMessage("duplicate"),
              name: ph.file.name,
            },
          }));
        }
      } else {
        photoHashes.current.set(hash, ph.id);
      }
    }
    await Promise.all(
      targets
        .filter((ph) => !duplicates.has(ph.id))
        .map(async (ph) => {
          try {
            const stats = await photoAnalysis(() => analyzePhotoFile(ph.file));
            const kind = stats ? classifyPhotoQuality(stats) : null;
            if (kind && photosRef.current.some((p) => p.id === ph.id)) {
              setPhotoWarnings((prev) => ({
                ...prev,
                [ph.id]: {
                  photoId: ph.id,
                  kind,
                  message: qualityMessage(kind),
                  name: ph.file.name,
                },
              }));
            }
          } catch {
            /* advisory only — a failed check is no warning, never an error */
          }
        }),
    );
  };

  const uploadFiles = async (files: FileList | null, category: string | null = null) => {
    if (!files || !files.length) return;
    const room = Math.max(0, PHOTO_CAP - photosRef.current.length);
    if (room === 0) {
      setErr(`Photo limit reached (${PHOTO_CAP}). Remove some to add more.`);
      return;
    }
    const picked = Array.from(files);
    const accepted = picked.slice(0, room);
    if (picked.length > accepted.length) {
      setErr(
        `Only ${room} more photo${room === 1 ? "" : "s"} fit (max ${PHOTO_CAP}). Added the first ${accepted.length}.`,
      );
    } else {
      setErr(null);
    }
    const offlineNow = isNavigatorOffline();
    const batch: Photo[] = accepted.map((file) => ({
      id: `${Date.now()}-${photoSeq.current++}`,
      file,
      blobName: null,
      previewUrl: createTrackedObjectUrl(file),
      state: offlineNow ? ("failed" as const) : ("uploading" as const),
      ...(offlineNow
        ? {
            failReason: OFFLINE_QUEUED_PHOTO_MESSAGE,
            failedOffline: true,
            autoRetry: false,
          }
        : { uploadStartedAt: Date.now() }),
      category,
    }));
    // Keep the ref ahead of re-render so a second library pick mid-upload
    // still sees the true remaining room.
    photosRef.current = [...photosRef.current, ...batch];
    setPhotos(photosRef.current);
    // Snapshot picked files into RAM right away so Android content:// grants
    // cannot be revoked mid-upload. Update photosRef synchronously first so a
    // second library pick mid-upload still sees the true remaining room.
    const uploads = batch.map(async (ph) => {
      const ready = await materializePickedFile(ph.file);
      if (!photosRef.current.some((p) => p.id === ph.id)) return;
      if (ready !== ph.file) {
        patchPhoto(ph.id, { file: ready });
      }
      await uploadOne(ph.id, ready);
    });
    void assessPhotos(batch);
    await Promise.all(uploads);
  };

  // Put back what the last page life had — "Take photo" often costs the page
  // (see photoDraft.ts). Unfinished uploads resume from the saved bytes.
  // Blob names already on the server draft come back too, without replacing
  // the on-device bytes.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const saved = await loadDraftPhotos(code, token, undefined, undefined, draftScope);
      if (cancelled) return;
      photosRestored.current = true;
      const have = new Set(photosRef.current.map((p) => p.id));
      const offlineAtRestore = isNavigatorOffline();
      const fromDevice: Photo[] = saved
        .filter(({ photo }) => !have.has(photo.id))
        .map(({ photo, file }): Photo => ({
          id: photo.id,
          file: file ?? new File([], photo.name || "photo.jpg", { type: photo.type || "image/jpeg" }),
          blobName: photo.blobName,
          previewUrl: file ? createTrackedObjectUrl(file) : "",
          state: photo.blobName
            ? "done"
            : offlineAtRestore
              ? "failed"
              : "uploading",
          ...(photo.blobName
            ? {}
            : offlineAtRestore
              ? {
                  failReason: OFFLINE_QUEUED_PHOTO_MESSAGE,
                  failedOffline: true,
                  autoRetry: false,
                }
              : { uploadStartedAt: Date.now() }),
          category: photo.category,
          ...(photo.sha256 ? { sha256: photo.sha256 } : {}),
          ...(typeof photo.multipleReceiptsCount === "number" &&
          photo.multipleReceiptsCount >= 2
            ? { multipleReceiptsCount: photo.multipleReceiptsCount }
            : {}),
        }));
      const seen = new Set([...have, ...fromDevice.map((p) => p.id)]);
      const fromServer: Photo[] = (restored.current?.photos ?? [])
        .filter((photo) => photo.blobName && !seen.has(photo.id))
        .map((photo): Photo => ({
          id: photo.id,
          file: new File([], photo.name || "photo.jpg", { type: photo.type || "image/jpeg" }),
          blobName: photo.blobName,
          previewUrl: "",
          state: "done",
          category: photo.category,
          ...(photo.sha256 ? { sha256: photo.sha256 } : {}),
          ...(typeof photo.multipleReceiptsCount === "number" &&
          photo.multipleReceiptsCount >= 2
            ? { multipleReceiptsCount: photo.multipleReceiptsCount }
            : {}),
        }));
      const back = [...fromDevice, ...fromServer];
      photosRef.current = [...back, ...photosRef.current];
      setPhotos(photosRef.current);
      // Hydrate persisted multi-receipt blockers immediately so a page reload
      // or iOS tab discard never wipes the red badge or submit block.
      const restoredBlockedReads: Record<string, ReceiptReadResult> = {};
      for (const ph of back) {
        if (
          typeof ph.multipleReceiptsCount === "number" &&
          ph.multipleReceiptsCount >= 2
        ) {
          restoredBlockedReads[ph.id] = multipleReceiptsSyntheticRead(
            ph.multipleReceiptsCount,
          );
        }
      }
      if (Object.keys(restoredBlockedReads).length > 0) {
        receiptReadsRef.current = {
          ...restoredBlockedReads,
          ...receiptReadsRef.current,
        };
        setReceiptReads((prev) => ({ ...restoredBlockedReads, ...prev }));
      }
      // Resume background receipt OCR for already-uploaded receipt photos that
      // still have local bytes and haven't been flagged yet (e.g. tab discarded
      // mid-scan before /receipt-read returned).
      for (const ph of back) {
        if (
          ph.state === "done" &&
          ph.file.size > 0 &&
          !(ph.id in restoredBlockedReads)
        ) {
          runReceiptRead(ph.id, ph.file, Promise.resolve(), ph.blobName);
        }
      }
      writeDraftPhotos(
        code,
        token,
        photosRef.current.filter((p) => !p.unrecoverable).map(draftPhotoOf),
        undefined,
        draftScope,
      );
      if (offlineAtRestore) {
        await Promise.all(
          back
            .filter((p) => !p.blobName && p.file.size > 0)
            .map((ph) => stageOfflinePhotoFile(ph.id, ph.file)),
        );
      } else {
        await Promise.all(
          back.filter((p) => p.state === "uploading").map((ph) => uploadOne(ph.id, ph.file)),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, token]);

  useEffect(() => {
    if (!photosRestored.current || submittedRef.current) return;
    writeDraftPhotos(
      code,
      token,
      photos.filter((p) => !p.unrecoverable).map(draftPhotoOf),
      undefined,
      draftScope,
    );
  }, [code, token, photos, draftScope]);

  const retryOne = async (id: string) => {
    const target = photosRef.current.find(
      (p) => p.id === id && p.state === "failed" && !p.unrecoverable,
    );
    if (!target) return;
    setErr(null);
    cancelAutoRetry(id);
    autoRetriesUsed.current.delete(id);
    if (isNavigatorOffline()) {
      await uploadOne(target.id, target.file, Boolean(target.prepared));
      return;
    }
    patchPhoto(id, {
      state: "uploading",
      uploadStartedAt: Date.now(),
      autoRetry: false,
    });
    await uploadOne(target.id, target.file, Boolean(target.prepared));
  };

  const retryFailed = async () => {
    const stuck = photosRef.current.filter((p) => p.state === "failed" && !p.unrecoverable);
    if (!stuck.length) return;
    setErr(null);
    const ids = new Set(stuck.map((p) => p.id));
    for (const id of ids) {
      cancelAutoRetry(id);
      autoRetriesUsed.current.delete(id);
    }
    if (!isNavigatorOffline()) {
      setPhotos((p) =>
        p.map((ph) =>
          ids.has(ph.id)
            ? {
                ...ph,
                state: "uploading",
                uploadStartedAt: Date.now(),
                autoRetry: false,
              }
            : ph,
        ),
      );
    }
    await Promise.all(stuck.map((ph) => uploadOne(ph.id, ph.file, Boolean(ph.prepared))));
  };

  const removeFailed = () => {
    const failed = photosRef.current.filter((p) => p.state === "failed");
    if (!failed.length) return;
    for (const ph of failed) {
      cancelAutoRetry(ph.id);
      revokeTrackedObjectUrl(ph.previewUrl);
    }
    const failedIds = new Set(failed.map((p) => p.id));
    const next = photosRef.current.filter((p) => p.state !== "failed");
    photosRef.current = next;
    setPhotos(next);
    setReceiptReads((prev) => {
      const copy = { ...prev };
      for (const id of failedIds) delete copy[id];
      receiptReadsRef.current = copy;
      return copy;
    });
    for (const id of failedIds) receiptReadPending.current.delete(id);
    setReceiptReadingIds((prev) => {
      const copy = new Set(prev);
      for (const id of failedIds) copy.delete(id);
      return copy;
    });
    void deleteDraftPhotoFiles(code, token, failed.map((p) => p.id));
  };

  // Keyed by id, never by index. Each bucket renders its OWN filtered slice, so
  // position 0 of a bucket is some arbitrary position in `photos` — the same
  // index-vs-id confusion that once wrote every upload result into one slot.
  const removePhoto = (id: string) => {
    const removed = photosRef.current.find((ph) => ph.id === id);
    if (removed) revokeTrackedObjectUrl(removed.previewUrl);
    const next = photosRef.current.filter((ph) => ph.id !== id);
    photosRef.current = next;
    setPhotos(next);
    cancelAutoRetry(id);
    setPhotoWarnings((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    setReceiptReads((prev) => {
      if (!(id in prev)) return prev;
      const copy = { ...prev };
      delete copy[id];
      receiptReadsRef.current = copy;
      return copy;
    });
    receiptReadPending.current.delete(id);
    setReceiptReadingIds((prev) => {
      if (!prev.has(id)) return prev;
      const copy = new Set(prev);
      copy.delete(id);
      return copy;
    });
    for (const [hash, owner] of photoHashes.current) {
      if (owner === id) photoHashes.current.delete(hash);
    }
    shaByPhotoId.current.delete(id);
    shaPending.current.delete(id);
    void deleteDraftPhotoFiles(code, token, [id]);
  };

  // Reassign an uploaded photo to another bucket in 1 tap (zero re-upload).
  // Clears stale receipt blockers when moving out of a receipt bucket and kicks
  // off background receipt OCR when moving into a receipt bucket.
  const movePhoto = (photoId: string, targetBucketIdOrName: string) => {
    const outcome = reBucketPhotoState({
      photos: photosRef.current,
      receiptReads: receiptReadsRef.current,
      buckets,
      photoId,
      targetBucketIdOrName,
    });
    if (!outcome.changed) return;
    photosRef.current = outcome.photos;
    setPhotos(outcome.photos);
    if (!isExpenseReceiptBucket(outcome.targetBucket?.name)) {
      receiptReadsRef.current = outcome.receiptReads;
      setReceiptReads(outcome.receiptReads);
      receiptReadPending.current.delete(photoId);
      setReceiptReadingIds((prev) => {
        if (!prev.has(photoId)) return prev;
        const next = new Set(prev);
        next.delete(photoId);
        return next;
      });
    }
    if (photosRestored.current && !submittedRef.current) {
      writeDraftPhotos(
        code,
        token,
        outcome.photos.filter((p) => !p.unrecoverable).map(draftPhotoOf),
        undefined,
        draftScope,
      );
    }
    if (outcome.movedIntoReceipt && !isPhotosOnly) {
      const moved = outcome.photos.find((ph) => ph.id === photoId);
      if (
        moved &&
        moved.state === "done" &&
        moved.file.type.startsWith("image/") &&
        moved.file.size > 0 &&
        !(photoId in receiptReadsRef.current) &&
        !receiptReadPending.current.has(photoId)
      ) {
        runReceiptRead(
          photoId,
          moved.file,
          shaPending.current.get(photoId) ?? Promise.resolve(),
          moved.blobName,
        );
      }
    }
  };

  // Registry mapping photo bucket / field category keys to their live camera
  // input trigger so summary-level Retake buttons (PhotoQualityWarnings) remove
  // the bad photo AND immediately reopen the matching camera picker in one tap.
  const cameraTriggersRef = useRef<Map<string, () => void>>(new Map());
  const registerCameraTrigger = useCallback(
    (key: string, trigger: (() => void) | null) => {
      if (trigger) cameraTriggersRef.current.set(key, trigger);
      else cameraTriggersRef.current.delete(key);
    },
    [],
  );

  const retakePhoto = (id: string) => {
    const target = photosRef.current.find((ph) => ph.id === id);
    const key = target?.category ?? "__loose__";
    removePhoto(id);
    const trigger =
      cameraTriggersRef.current.get(key) ??
      cameraTriggersRef.current.get("__loose__");
    if (trigger) {
      trigger();
    } else {
      cameraRef.current?.click();
    }
  };

  const submit = async () => {
    if (inFlightSubmitRef.current) return;
    inFlightSubmitRef.current = true;
    try {
    setErr(null);
    const failValidation = (message: string, target?: string | null) => {
      setErr(message);
      if (target) scrollToCompletenessTarget(target);
    };
    const firstPhotoTarget =
      buckets.length > 0
        ? `bucket:${buckets[0].id}`
        : hasPhotoField
          ? templateFields.find((f) => isPhotoType(f.type))?.id ?? "photos"
          : "photos";
    const storeName = store.name.trim();
    const storeNumber = store.noNumber ? "" : store.number.trim().replace(/^#\s*/, "");
    if (storeIdentity) {
      if (!storeName) return failValidation("Enter the store name.", "store");
      if (!storeNumber && !store.noNumber) {
        return failValidation('Enter the store number, or tick "No store number".', "store");
      }
    }
    const storeFields = storeIdentity
      ? { storeName, storeNumber }
      : storeNumberAsk
        ? { storeNumber, storeNumberShown: storeNumberAsk.number }
        : {};
    // Ensure itinerary miles are in values before required-field checks
    // (covers any race where the mileage step → recap handoff lagged).
    const valuesForSubmit = { ...values };
    if (payableMiles != null && Number.isFinite(payableMiles)) {
      for (const f of templateFields) {
        if (!isMileageCustomFieldName(f.name) || isPhotoType(f.type)) continue;
        const cur = valuesForSubmit[f.id];
        const empty =
          cur == null ||
          (Array.isArray(cur) ? cur.length === 0 : String(cur).trim() === "");
        if (empty) valuesForSubmit[f.id] = String(payableMiles);
      }
    }
    // Required non-photo fields must be answered.
    for (const s of template?.sections ?? []) {
      for (const f of s.fields) {
        if (!f.required || isPhotoType(f.type) || !isFieldShown(f, valuesForSubmit)) continue;
        const v = valuesForSubmit[f.id];
        if (isSignatureType(f.type)) {
          const err = signatureError(Array.isArray(v) ? "" : String(v ?? ""));
          if (err) return failValidation(err, f.id);
          continue;
        }
        if (isLetterType(f.type)) {
          const letter = letterValue(Array.isArray(v) ? "" : String(v ?? ""));
          if (!letter) return failValidation("Last initial is one letter.", f.id);
          valuesForSubmit[f.id] = letter;
          continue;
        }
        if (
          f.name.trim().toLowerCase() === "first name" &&
          s.fields.some((other) => isSignatureType(other.type))
        ) {
          const raw = Array.isArray(v) ? "" : String(v ?? "");
          const err = clerkFirstNameError(raw);
          if (err) return failValidation(err, f.id);
          valuesForSubmit[f.id] = clerkFirstNameValue(raw);
        }
        if (isDropOffLocationsField(f)) {
          const dropErr = validateDropOffLocationsValue(
            Array.isArray(v) ? JSON.stringify(v) : String(v ?? ""),
          );
          if (dropErr) return failValidation(dropErr, f.id);
          continue;
        }
        const empty = v == null || (Array.isArray(v) ? v.length === 0 : String(v).trim() === "");
        if (empty) return failValidation(`Please fill in "${f.name}".`, f.id);
      }
    }
    // Dollar spend fields: 2489 (no period) is rejected, not treated as
    // two thousand. 24.89 / 24.8 / 2489.00 store as a numeric dollar string.
    for (const s of template?.sections ?? []) {
      for (const f of s.fields) {
        if (isPhotoType(f.type) || !isSpendAmountField(f)) continue;
        const v = valuesForSubmit[f.id];
        const raw = Array.isArray(v) ? "" : String(v ?? "");
        const spendErr = spendAmountError(raw);
        if (spendErr) return failValidation(`${f.name}: ${spendErr}`, f.id);
        const stored = spendAmountStored(raw);
        if (stored != null) valuesForSubmit[f.id] = stored;
      }
    }
    // Normalize comma decimals on non-spend decimal/mileage fields (European keyboards).
    for (const s of template?.sections ?? []) {
      for (const f of s.fields) {
        if (isPhotoType(f.type) || isSpendAmountField(f)) continue;
        const rawType = (f.type || "").toLowerCase();
        if (!rawType.includes("number") && !rawType.includes("decimal") && !/\bmileage\b/i.test(f.name || "")) {
          continue;
        }
        const v = valuesForSubmit[f.id];
        if (typeof v !== "string" || !v.includes(",")) continue;
        const parsed = parseLocaleNumber(v);
        if (parsed != null) valuesForSubmit[f.id] = String(parsed);
      }
    }
    const offlineForValidation = isNavigatorOffline() || allFailedOffline;
    // Photos that will go up later count, whether signal or service is down.
    const photosForChecks = allFailedOffline
      ? photos.map((p) => ({ ...p, failedOffline: true }))
      : photos;
    const coBrandErr = isPhotosOnly
      ? null
      : coBrand.validate(photosForChecks, { allowFailedOffline: offlineForValidation });
    if (coBrandErr) return failValidation(coBrandErr, "cobrand");
    const effectiveUsedCorpoCard = isPhotosOnly ? false : usedCorpoCard;
    if (!isPhotosOnly && effectiveUsedCorpoCard == null) {
      return failValidation("Please say whether a corporate card was used.", "corpo-card");
    }
    // Digests are computed after upload now; give any still-running one a
    // moment so the recap carries it, but never let one block filing.
    if (shaPending.current.size > 0) {
      await Promise.allSettled([...shaPending.current.values()]);
    }
    const donePhotos = photos.filter((p) => p.state === "done" && p.blobName);
    const hostDonePhotos = donePhotos.filter((p) => !isCoBrandPhotoCategory(p.category));
    const offlineNow = isNavigatorOffline() || allFailedOffline;
    // Photos that FAILED must never block: a BA standing in a parking lot on
    // one bar has to be able to finish and clock out. The button label tells
    // them exactly how many they're leaving behind, and Retry is right there.
    // Uploads still in flight get one warning when online; offline submits
    // queue immediately without waiting on network.
    if (!offlineNow && uploadingCount > 0) {
      const uploadingPhoto = photos.find((p) => p.state === "uploading");
      const uploadingTarget = uploadingPhoto?.category
        ? `bucket:${uploadingPhoto.category}`
        : firstPhotoTarget;
      const many = `${uploadingCount} photo${uploadingCount === 1 ? "" : "s"}`;
      const progress = ` (${uploadProgress.percent}% done)`;
      if (hostDonePhotos.length === 0 && offlineQueuedCount === 0) {
        return failValidation(`Still uploading ${many}${progress} — one moment.`, uploadingTarget);
      }
      if (!leaveBehindArmed.current) {
        leaveBehindArmed.current = true;
        return failValidation(
          `Still uploading ${many}${progress}. Wait for ${uploadingCount === 1 ? "it" : "them"}, or tap Submit again to send the ${donePhotos.length} that finished.`,
          uploadingTarget,
        );
      }
    }
    leaveBehindArmed.current = false;
    // Spend entered → the receipt photo must go with the recap. Checked before
    // the leave-behind path can file without it (the API would refuse it).
    const receiptNeedForSubmit = spendNeedingReceipt(templateFields, valuesForSubmit, buckets);
    const receiptBlock = receiptSubmitBlock(
      receiptNeedForSubmit,
      photosForChecks,
      offlineNow,
    );
    if (receiptBlock) {
      return failValidation(
        receiptBlock,
        receiptNeedForSubmit ? `bucket:${receiptNeedForSubmit.bucket.id}` : firstPhotoTarget,
      );
    }
    const hostOfflinePhotos = photos.filter(
      (p) =>
        !isCoBrandPhotoCategory(p.category) &&
        !p.unrecoverable &&
        (p.state === "failed" || (offlineNow && p.state === "uploading")),
    );
    if (hostDonePhotos.length === 0) {
      if (!(hostOfflinePhotos.length > 0 && offlineNow)) {
        return failValidation(
          failedCount > 0
            ? "No photos uploaded yet. Tap Retry, or check your signal."
            : isPhotosOnly
              ? "Add at least one photo."
              : "Add at least one photo of your event.",
          firstPhotoTarget,
        );
      }
    }
    // One receipt per photo: if OCR is still in flight for an uploaded receipt,
    // wait briefly before deciding so rapid Submit taps can't slip past the gate.
    // Offline or slow/unconfigured OCR fails open and never strands the BA.
    if (!offlineNow && receiptReadPending.current.size > 0) {
      setBusy(true);
      setChecking(true);
      setSubmitPhase("pending");
      try {
        await waitBrieflyForReceiptReads(receiptReadPending.current.values());
      } finally {
        setChecking(false);
        setBusy(false);
        setSubmitPhase("idle");
      }
    }
    const multiBlock = multipleReceiptSubmitBlock(
      photosRef.current,
      receiptReadsRef.current,
    );
    if (multiBlock) {
      setErr(multiBlock.message);
      scrollToCompletenessTarget(
        multiBlock.firstCategory ? `bucket:${multiBlock.firstCategory}` : "photos",
      );
      return;
    }

    const fieldValues = Object.entries(withoutHiddenValues(templateFields, valuesForSubmit))
      .map(([id, v]) => ({ customFieldId: id, value: Array.isArray(v) ? JSON.stringify(v) : String(v) }))
      .filter((fv) => fv.value !== "" && fv.value !== "[]");
    // Prefer Drop-off Locations JSON (Product Seeding), then Products Sampled
    // pills, then the plain per-SKU qty grid.
    const fromDropOffs = (() => {
      const out: { productId: string; quantity: number }[] = [];
      for (const f of templateFields) {
        if (!isDropOffLocationsField(f)) continue;
        const raw = valuesForSubmit[f.id];
        const locs = parseDropOffLocations(
          Array.isArray(raw) ? JSON.stringify(raw) : String(raw ?? ""),
        );
        out.push(...productSamplesFromDropOffs(locs));
      }
      // Merge duplicate productIds if multiple drop-off fields ever exist.
      const totals = new Map<string, number>();
      for (const row of out) {
        totals.set(row.productId, (totals.get(row.productId) ?? 0) + row.quantity);
      }
      return [...totals.entries()].map(([productId, quantity]) => ({
        productId,
        quantity,
      }));
    })();
    const fromPills = (() => {
      if (!hasProductsSampledMultiselect) return [] as { productId: string; quantity: number }[];
      const selected: string[] = [];
      for (const f of templateFields) {
        if (!isProductsSampledMultiselect(f)) continue;
        const raw = values[f.id];
        if (Array.isArray(raw)) selected.push(...raw.map(String));
      }
      return productSamplesFromSelections(
        selected,
        samples,
        template?.products ?? [],
        (raw) => {
          const n = Number(raw);
          return Number.isFinite(n) ? n : null;
        },
      );
    })();
    const fromGrid = Object.entries(samples)
      .map(([productId, q]) => ({ productId, quantity: Number(q) }))
      .filter((s) => Number.isFinite(s.quantity) && s.quantity > 0);
    const productSamples =
      fromDropOffs.length > 0
        ? fromDropOffs
        : fromPills.length > 0
          ? fromPills
          : hasProductsSampledMultiselect
            ? []
            : fromGrid;
    // [] when the form asks and nothing was sold; left out when it does not ask.
    const productSalesPayload = template?.productSales
      ? Object.entries(productSales)
          .map(([productId, q]) => ({ productId, quantity: Number(q) }))
          .filter((s) => Number.isFinite(s.quantity) && s.quantity > 0)
      : undefined;
    const fromSamples = engagementsFromSamplesGiven(templateFields, values);
    const typed = engagements.trim() === "" ? null : Number(engagements);
    const totalEngagements = fromSamples ?? (Number.isFinite(typed) ? typed : null);
    const submittedAt = new Date().toISOString();

    // The brand total read off the receipt photos, so the check can compare
    // it with the spend answer, and what the ambassador did with the notes
    // on screen. Both ride with the recap; the server re-runs the check and
    // only marks its own findings confirmed.
    const receiptSpend = receiptCombinedProposal
      ? { total: receiptCombinedProposal.proposedSpend }
      : null;
    let submitCheck = recapCheckAnswers(checkItems, checkConfirmed, receiptSpend);

    const before = readPendingRecap(code, undefined, submitKey);
    // Every photo on the form goes along: the ones still uploading are sent
    // from this phone after the answers. photosRef, because uploads finish
    // while the checks above run.
    const keepOnPhone = (tried: boolean) => {
      const photoFiles: Record<string, File> = {};
      const current = photosRef.current.filter((p) => !p.unrecoverable);
      const files = current.map((p) => {
        if (!p.blobName) photoFiles[p.id] = p.file;
        return {
          id: p.id,
          blobName: p.blobName,
          category: p.category,
          ...(shaOf(p) ? { sha256: shaOf(p) } : {}),
          filename: p.file.name || "photo.jpg",
          contentType: browserPlayableContentType({
            type: p.file.type,
            name: p.file.name,
          }),
        };
      });
      const coBrandsBody = coBrand.payload(
        current
          .filter((p) => p.blobName && isCoBrandPhotoCategory(p.category))
          .map((p) => ({
            blobName: p.blobName!,
            category: p.category,
            ...(shaOf(p) ? { sha256: shaOf(p) } : {}),
          })),
      );
      return enqueueRecap({
        code,
        token,
        fieldValues,
        files,
        productSamples,
        ...(productSalesPayload ? { productSales: productSalesPayload } : {}),
        totalEngagements: isPhotosOnly ? null : totalEngagements,
        templateId: template?.id,
        usedCorpoCard: effectiveUsedCorpoCard,
        ...storeFields,
        ...(coBrandsBody ? { coBrands: coBrandsBody } : {}),
        submitCheck,
        forceNew,
        shiftLabel: forceNew ? shiftLabel : undefined,
        secondShift: Boolean(forceNew && shiftLabel),
        submittedAt,
        photoFiles,
        id: submitKey,
        draft: draftSnapshot(),
        ...(recapOnly ? { recapOnly } : {}),
        ...(tried ? { tried } : {}),
        ...(opened.filed || readFiledRecap(code, token)?.key === submitKey
          ? { filed: true }
          : {}),
      });
    };
    const putBack = () => {
      if (before) writePendingRecap(before);
      else clearPendingRecap(code, undefined, submitKey);
    };
    /** The recap waits on this phone: leave the form, or say that it cannot. */
    const leaveQueued = (row: { unsaved?: true }) => {
      if (row.unsaved) {
        putBack();
        setErr(NO_ROOM_MESSAGE);
        setBusy(false);
        setSubmitPhase("idle");
        return;
      }
      // The waiting recap has these answers now, so the next "File another"
      // starts blank. A shift draft stays until the server has the recap.
      if (draftScope === "additional") {
        submittedRef.current = true;
        clearScopedDraft(code, token, draftScope);
      }
      onQueued();
    };

    // One look at the answers before they go in. Skipped offline, and it can
    // only ever add a note: any failure or delay returns nothing and the
    // recap files as it always has.
    const answers = answersSignature(fieldValues, totalEngagements, photos.length);
    if (
      !isPhotosOnly &&
      !offlineNow &&
      checkedAnswers.current !== answers &&
      checkRuns.current < RECAP_CHECK_MAX_RUNS
    ) {
      checkRuns.current += 1;
      setBusy(true);
      setChecking(true);
      setSubmitPhase("pending");
      const notes = await requestRecapCheck({
        origin: apiOrigin(),
        code,
        session: token,
        fieldValues,
        totalEngagements,
        photoCount: photos.length,
        receiptSpend,
      });
      checkedAnswers.current = answers;
      setChecking(false);
      if (notes.length > 0) {
        setCheckItems(notes);
        setBusy(false);
        setSubmitPhase("idle");
        return;
      }
      // Nothing left to ask about: notes from an earlier check were fixed.
      submitCheck = recapCheckAnswers([], checkConfirmed, receiptSpend);
    }
    setCheckItems([]);

    setBusy(true);
    setSubmitPhase("pending");
    try {
      // Recap can be drafted offline. If a clock-in is still queued, attach
      // it first so the API sees the shift that started at tap time.
      await flushPendingClock({
        code,
        postClock: (body) => postCheckinClock(code, { session: token, ...body }),
      });
      await flushPendingMileage({
        code,
        postMileage: (body) =>
          postCheckinPayableMileage(code, { session: token, ...body }),
      });
      // A recap may not overtake an earlier one that is still waiting: the
      // line sends them in order.
      const mustWait =
        offlineNow ||
        readPendingRecaps(code).some(
          (r) => r.id !== submitKey && r.token === token && !r.late && !r.rejected,
        );
      if (mustWait) {
        leaveQueued(await keepOnPhone(false));
        return;
      }
      // On the phone first, then on the wire: whatever happens to the page in
      // between, the recap and its key are still here.
      const keeping = keepOnPhone(true);
      const posted = await takeRecapTurn(code, async () => {
        const row = await keeping;
        return postPendingRecap(
          row,
          {
            session: token,
            idempotencyKey: submitKey,
            fieldValues,
            files: row.files
              .filter((f) => f.blobName && !isCoBrandPhotoCategory(f.category))
              .map((f) => ({
                blobName: f.blobName,
                category: f.category,
                ...(f.sha256 ? { sha256: f.sha256 } : {}),
              })),
            productSamples,
            ...(productSalesPayload ? { productSales: productSalesPayload } : {}),
            totalEngagements: isPhotosOnly ? null : totalEngagements,
            templateId: template?.id,
            usedCorpoCard: effectiveUsedCorpoCard,
            ...storeFields,
            ...(row.coBrands ? { coBrands: row.coBrands } : {}),
            ...submitCheck,
          },
          (body) => postCheckinRecap(code, body),
        );
      }).catch((): RecapPostResult => ({ ok: false, status: 0 }));
      const row = await keeping;
      if (!posted.ok && !posted.already) {
        if (shouldQueueRecapResponse(posted.status)) {
          // No answer, a gateway page, or a server fault: the recap is fine,
          // the trip wasn't. Keep it on the phone and send it again.
          leaveQueued(row);
          return;
        }
        // The form stays open with the reason. A copy that was waiting before
        // is held too, with these newer answers.
        if (before) markRecapRejected(row, posted);
        else clearPendingRecap(code, undefined, submitKey);
        if (posted.errorCode === "multiple_receipts") {
          const blockedSet = new Set(posted.blockedBlobs ?? []);
          const matched = photosRef.current.filter(
            (ph) => ph.blobName && blockedSet.has(ph.blobName),
          );
          if (matched.length > 0) {
            const synthetic: Record<string, ReceiptReadResult> = {};
            const matchedIds = new Set(matched.map((ph) => ph.id));
            for (const ph of matched) {
              synthetic[ph.id] = multipleReceiptsSyntheticRead(2);
            }
            setPhotos((prev) =>
              prev.map((ph) =>
                matchedIds.has(ph.id)
                  ? { ...ph, multipleReceiptsCount: ph.multipleReceiptsCount ?? 2 }
                  : ph,
              ),
            );
            receiptReadsRef.current = { ...receiptReadsRef.current, ...synthetic };
            setReceiptReads((prev) => ({ ...prev, ...synthetic }));
            scrollToCompletenessTarget(
              matched[0].category ? `bucket:${matched[0].category}` : "photos",
            );
          }
        }
        setErr(
          posted.held
            ? `${posted.message}. Your answers are saved on this phone. Contact Ignite if the change is missing.`
            : posted.message || "Couldn't submit your recap.",
        );
        setBusy(false);
        setSubmitPhase("idle");
        return;
      }
      // Filed. Photos that did not go along stay in the line and follow.
      const sent = {
        ...row,
        files: row.files.map((f) => ({
          ...f,
          blobName:
            f.blobName ?? photosRef.current.find((p) => p.id === f.id)?.blobName ?? null,
        })),
      };
      const sentIds = new Set(row.files.filter((f) => f.blobName).map((f) => f.id));
      const missing = sent.files.filter((f) => !sentIds.has(f.id));
      const noRoom = row.unsaved && missing.some((f) => !f.blobName);
      const kept = await settleSentRecap(
        noRoom ? { ...sent, files: sent.files.filter((f) => sentIds.has(f.id)) } : sent,
        sentIds,
      );
      writeShiftReceiptSnapshot(code, token, {
        samplesCount: computeRecapSamplesCount({ productSamples, totalEngagements }),
        photosCount: sentIds.size,
        filedAt: submittedAt,
      });
      if (noRoom || !kept) {
        // The only copy of those photos is this page, so it stays.
        setErr(
          `Your recap was sent, but ${missing.length} photo${missing.length === 1 ? " is" : "s are"} only on this page. Your phone is out of space. Keep this page open until ${missing.length === 1 ? "it uploads" : "they upload"}, then tap Submit again.`,
        );
        setBusy(false);
        setSubmitPhase("idle");
        return;
      }
      // The draft has served its purpose. Cleared before the parent unmounts
      // this form so a later shift can't resurrect these answers.
      submittedRef.current = true;
      for (const id of [...retryTimers.current.keys()]) cancelAutoRetry(id);
      clearScopedDraft(code, token, draftScope);
      // A reload from here on shows the shift, not this form again.
      writeOpenRecap(code, token, null);
      setSubmitPhase("success");
      await holdActionSuccess();
      await onSubmitted();
    } catch (error) {
      // The draft and, if the send had started, the waiting copy are still on
      // this phone. Never a spinner, and never gone.
      setErr(
        isOfflineClockFailure({ error })
          ? "No signal. Your answers are saved on this phone — tap Submit again when you have bars."
          : "Couldn't send your recap. Your answers are saved on this phone — tap Submit to try again.",
      );
      setBusy(false);
      setSubmitPhase("idle");
    }
    } finally {
      inFlightSubmitRef.current = false;
    }
  };

  if (!template) {
    return (
      <div style={{ ...card, textAlign: "center" }}>
        <p style={{ opacity: 0.7 }}>This event has no recap form set up. Ask your lead.</p>
        <button style={{ ...secondaryBtn, marginTop: 12 }} onClick={onCancel}>
          Back
        </button>
      </div>
    );
  }

  const pendingClock = readPendingClock(code);
  // This form's own copy, once it waits. While it is being sent the button says so.
  const pendingRecap = busy ? null : readPendingRecap(code, undefined, submitKey);
  const pendingMileage = readPendingMileage(code);
  const completenessValues = { ...values };
  if (payableMiles != null && Number.isFinite(payableMiles)) {
    for (const f of templateFields) {
      if (!isMileageCustomFieldName(f.name) || isPhotoType(f.type)) continue;
      const cur = completenessValues[f.id];
      if (cur == null || (Array.isArray(cur) ? cur.length === 0 : String(cur).trim() === "")) {
        completenessValues[f.id] = String(payableMiles);
      }
    }
  }
  const completenessItems = buildCompletenessItems({
    fields: templateFields,
    values: completenessValues,
    buckets,
    photos: photos.map((p) => ({
      category: p.category,
      state: p.state,
      failedOffline: Boolean(p.failedOffline) || allFailedOffline,
    })),
    hasPhotoField,
    usedCorpoCard,
    storeIdentity: Boolean(storeIdentity),
    store,
    multipleReceiptBlock: multiReceiptBlock,
  });
  const totalCheckpoints =
    (storeIdentity ? 1 : 0) +
    templateFields.filter((f) => f.required && !isPhotoType(f.type) && isFieldShown(f, completenessValues)).length +
    1 +
    Math.max(1, buckets.filter((b) => b.min > 0).length);

  // On signal with every photo turned away: it is the photo service, not the phone.
  const waitLabel =
    isOffline || offlineQueuedCount > 0
      ? "Save & send when back online"
      : "Save & send later";
  const submitAccentBg = safeButtonAccent(accent);
  const submitAccentInk = inkOnAccent(submitAccentBg);
  const trimmedEventAddress = (eventAddress ?? "").trim();
  const trimmedEventName = (eventName ?? "").trim();
  const activeStoreLabel =
    trimmedEventAddress &&
    trimmedEventName &&
    !trimmedEventName.toLowerCase().includes(trimmedEventAddress.toLowerCase())
      ? `${trimmedEventName} · ${trimmedEventAddress}`
      : trimmedEventAddress || trimmedEventName;
  const activeProgramLabel = (programName ?? "").trim();

  const completionSummary = computeCompletionSummary({
    totalCheckpoints,
    remainingItems: completenessItems.length,
  });
  const remainingCount = completenessItems.length;
  const allRequiredComplete = remainingCount === 0;
  const progressBarInk = allRequiredComplete
    ? "var(--spark-ok-ink, #166534)"
    : inkAccentOnLight(accent);

  const visibleTemplateSections = template.sections.filter(
    (s) =>
      s.fields.filter(
        (f) => !isMileageCustomFieldName(f.name) && isFieldShown(f, values),
      ).length > 0,
  );
  const hasProductSamplesGrid =
    template.productSamples &&
    template.products.length > 0 &&
    !hasProductsSampledMultiselect &&
    !hasDropOffLocations;
  const hasSamples =
    hasProductSamplesGrid ||
    (template.productSales && template.products.length > 0);
  const hasPhotosSection =
    buckets.length > 0 || (buckets.length === 0 && !hasPhotoField);
  const hasMileageSection = template.sections.some((s) =>
    s.fields.some((f) => isMileageCustomFieldName(f.name)),
  );
  const sectionNavItems: Array<{ label: string; target: string }> = [
    ...visibleTemplateSections.map((s) => ({
      label: s.name.trim() || tf(lang, "Details"),
      target: `section-${s.id}`,
    })),
    ...(hasSamples
      ? [
          {
            label: hasProductSamplesGrid ? tf(lang, "Samples") : tf(lang, "Sales"),
            target: "section-samples",
          },
        ]
      : []),
    ...(hasPhotosSection
      ? [
          {
            label: tf(lang, "Photos"),
            target: buckets.length > 0 ? "section-photos" : "photos",
          },
        ]
      : []),
    ...(hasMileageSection
      ? [{ label: tf(lang, "Mileage"), target: "section-mileage" }]
      : []),
  ];
  const showSectionJumpBar =
    !isPhotosOnly && (template.sections.length >= 2 || sectionNavItems.length >= 2);
  const hasVoiceQuickFill = Boolean(token && !isPhotosOnly);
  const hasTallyQuickFill = Boolean(
    token && !isPhotosOnly && (tallyFieldIds.length > 0 || showProductGrid),
  );
  const unresolvedProductVoiceConflicts = !showProductGrid
    ? voiceConflicts.filter((c) => c.kind === "product")
    : [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* ── Unified Slim Sticky Header Bar (~80–90px total) ── */}
      <div
        data-testid="recap-sticky-top"
        style={{
          position: "sticky",
          top: 0,
          zIndex: 20,
          display: "flex",
          flexDirection: "column",
          gap: 6,
          padding: "6px 0 0",
          background: "#ffffff",
          borderBottom: isPhotosOnly ? "1px solid rgba(23, 26, 28, 0.08)" : "none",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            paddingBottom: isPhotosOnly ? 6 : 0,
          }}
        >
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 4,
              minHeight: 44,
              padding: "0 11px 0 9px",
              borderRadius: "var(--spark-radius-control)",
              border: "1px solid rgba(23, 26, 28, 0.16)",
              background: "#ffffff",
              color: "#171a1c",
              fontSize: 13.5,
              fontWeight: 600,
              cursor: busy ? "not-allowed" : "pointer",
              flexShrink: 0,
            }}
          >
            <span aria-hidden="true">←</span>
            <span>{tf(lang, "Back")}</span>
          </button>
          <div style={{ flex: 1, minWidth: 0, textAlign: "center" }}>
            <div
              style={{
                fontSize: 14,
                fontWeight: 700,
                color: "#171a1c",
                lineHeight: 1.25,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {isPhotosOnly ? tf(lang, "Add photos") : template.name || tf(lang, "Event recap")}
            </div>
            {eventDate || (!isPhotosOnly && savedAt) ? (
              <div
                aria-live="polite"
                style={{
                  color: "#5b6469",
                  fontSize: 12.5,
                  lineHeight: 1.25,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {eventDate
                  ? isPhotosOnly
                    ? fmtDay(eventDate)
                    : `Recap for ${fmtDay(eventDate)}`
                  : null}
                {!isPhotosOnly && eventDate && forceNew && shiftLabel
                  ? ` · ${shiftLabel}`
                  : !isPhotosOnly && eventDate && forceNew
                    ? " · additional filing"
                    : ""}
                {!isPhotosOnly && savedAt
                  ? `${eventDate ? " · " : ""}${draftSavedLabel(savedAt)}`
                  : ""}
              </div>
            ) : null}
          </div>
          {!isPhotosOnly ? (
            <button
              type="button"
              data-testid="recap-required-progress"
              aria-label={
                remainingCount > 0
                  ? `${completionSummary.completed} of ${completionSummary.total} required ready — jump to next needed`
                  : `${completionSummary.total} of ${completionSummary.total} required ready`
              }
              onClick={() =>
                scrollToCompletenessTarget(
                  remainingCount > 0 ? completenessItems[0].target : "section-submit",
                )
              }
              style={{
                padding: "4px 10px",
                minWidth: 44,
                minHeight: 44,
                borderRadius: "var(--spark-radius-control)",
                border:
                  remainingCount > 0
                    ? "1px solid rgba(239, 90, 42, 0.35)"
                    : "1px solid rgba(22, 101, 52, 0.3)",
                background: remainingCount > 0 ? "#fff7ed" : "#f0fdf4",
                color: remainingCount > 0 ? "#9a3412" : "#166534",
                fontSize: 12,
                fontWeight: 700,
                fontVariantNumeric: "tabular-nums",
                cursor: "pointer",
                whiteSpace: "nowrap",
                flexShrink: 0,
                touchAction: "manipulation",
              }}
            >
              {remainingCount > 0
                ? `${completionSummary.completed}/${completionSummary.total}`
                : `${completionSummary.total}/${completionSummary.total} ✓`}
            </button>
          ) : (
            <div style={{ width: 44, flexShrink: 0 }} aria-hidden="true" />
          )}
        </div>
        {syncIndicator ? (
          <div
            data-testid="recap-sticky-sync-slot"
            style={{
              display: "flex",
              justifyContent: "center",
              paddingBottom: 2,
            }}
          >
            {syncIndicator}
          </div>
        ) : null}
        {showSectionJumpBar ? (
          <nav
            aria-label={tf(lang, "Recap sections")}
            data-testid="recap-section-jump-bar"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              overflowX: "auto",
              minWidth: 0,
              paddingBottom: 2,
              WebkitOverflowScrolling: "touch",
              scrollbarWidth: "none",
            }}
          >
            {sectionNavItems.map((item) => {
              const active = activeSectionTarget === item.target;
              return (
                <button
                  key={item.target}
                  type="button"
                  onClick={() => {
                    setActiveSectionTarget(item.target);
                    scrollToCompletenessTarget(item.target, {
                      focus: false,
                      highlight: false,
                    });
                  }}
                  style={{
                    padding: "6px 12px",
                    minHeight: 44,
                    borderRadius: "var(--spark-radius-control)",
                    border: active
                      ? "1px solid #171a1c"
                      : "1px solid rgba(23, 26, 28, 0.14)",
                    background: active ? "#171a1c" : "#ffffff",
                    color: active ? "#ffffff" : "#434a4e",
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                    touchAction: "manipulation",
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        ) : null}
        {!isPhotosOnly ? (
          <div
            data-testid="recap-progress-track"
            role="progressbar"
            aria-label={tf(lang, "Recap completion")}
            aria-valuemin={0}
            aria-valuemax={completionSummary.total}
            aria-valuenow={completionSummary.completed}
            style={{
              height: 3,
              borderRadius: 999,
              background: "rgba(23, 26, 28, 0.1)",
              overflow: "hidden",
              marginTop: showSectionJumpBar ? 0 : 2,
            }}
          >
            <div
              style={{
                width: `${completionSummary.pct}%`,
                height: "100%",
                borderRadius: 999,
                background: progressBarInk,
                transition: "width 180ms ease-out",
              }}
            />
          </div>
        ) : null}
      </div>
      {!isPhotosOnly && (activeStoreLabel || activeProgramLabel) ? (
        <div
          data-testid="recap-form-shift-context"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "4px 10px",
            padding: "10px 14px",
            borderRadius: "var(--spark-radius-control)",
            background: "#ffffff",
            border: "1px solid rgba(23, 26, 28, 0.1)",
            fontSize: 12.5,
            lineHeight: 1.4,
            color: "#434a4e",
          }}
        >
          {activeStoreLabel ? (
            <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
              <span style={{ color: "#5b6469", fontWeight: 600 }}>{tf(lang, "Store")}: </span>
              <strong style={{ color: "#171a1c" }}>{activeStoreLabel}</strong>
            </div>
          ) : null}
          {activeProgramLabel ? (
            <span
              style={{
                flexShrink: 0,
                fontSize: 12.5,
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: "var(--spark-radius-control)",
                background: "#f8f9f9",
                border: "1px solid rgba(23, 26, 28, 0.12)",
                color: "#171a1c",
              }}
            >
              {activeProgramLabel}
            </span>
          ) : null}
        </div>
      ) : null}
      {/* ── Sync & Signal Status Bar ── */}
      {(isOffline || uploadingCount > 0 || failedCount > 0) && (
        <div
          role="status"
          aria-live="polite"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 14px",
            borderRadius: "var(--spark-radius-control)",
            background: failedCount > 0 || isOffline ? "#fff7ed" : "#ffffff",
            border: `1px solid ${failedCount > 0 || isOffline ? "#ab3a0c" : "rgba(0,0,0,0.14)"}`,
            boxShadow: "0 2px 8px rgba(0,0,0,0.05)",
          }}
        >
          {isOffline && failedCount === 0 && (
            <span style={{ fontSize: 13, flex: 1, color: "#9a3412", fontWeight: 600 }}>
              {tf(lang, "Offline — your answers & photos stay saved on this device until signal returns.")}
            </span>
          )}
          {!isOffline && uploadingCount > 0 && failedCount === 0 && (
            <span style={{ fontSize: 13, flex: 1, color: "#171a1c", fontWeight: 500 }}>
              Uploading {uploadingCount} photo{uploadingCount === 1 ? "" : "s"}…
              {doneCount > 0 ? ` (${doneCount} saved)` : ""}
            </span>
          )}
          {failedCount > 0 && (
            <>
              <span style={{ fontSize: 13, flex: 1, color: "#9a3412", fontWeight: 600 }}>
                {failedCount} photo{failedCount === 1 ? "" : "s"} didn&apos;t upload.
                {isOffline
                  ? " You're offline — they'll stay saved until signal returns."
                  : ""}
              </span>
              {!isOffline && photos.some((p) => p.state === "failed" && !p.unrecoverable) && (
                <button
                  type="button"
                  onClick={retryFailed}
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    padding: "8px 12px",
                    minHeight: 44,
                    borderRadius: "var(--spark-radius-control)",
                    border: "1px solid #9a3412",
                    color: "#9a3412",
                    background: "#ffffff",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {tf(lang, "Retry")}
                </button>
              )}
            </>
          )}
        </div>
      )}
      {pendingClock ? (
        <p style={{ ...errText, color: "#92400e", margin: 0 }}>
          {offlineClockBanner(pendingClock.clockedInAt)} You can still fill this
          recap — it stays on this device until it sends.
        </p>
      ) : null}
      {pendingMileage ? (
        <p style={{ ...errText, color: "#92400e", margin: 0 }}>
          {offlineMileageBanner()}
        </p>
      ) : null}
      {pendingRecap ? (
        <p style={{ ...errText, color: "#92400e", margin: 0 }}>
          {pendingRecapBanner(pendingRecap)}
        </p>
      ) : null}
      {restoredOnOpen.current && restored.current?.savedAt ? (
        <p
          role="status"
          style={{
            margin: 0,
            padding: "10px 12px",
            borderRadius: "var(--spark-radius-control)",
            background: "#ecfccb",
            color: "#17683e",
            fontSize: 14,
            lineHeight: 1.4,
          }}
        >
          {restoredDraftBanner(restored.current.savedAt)}
        </p>
      ) : null}
      {opened.asSent ? (
        <p role="status" style={{ ...helperText, margin: 0 }}>
          {isPhotosOnly
            ? "These are the photos you already sent. Add more, then save."
            : "This is the recap you already sent. Change what you need, then submit it again."}
        </p>
      ) : null}
      {otherDraft ? (
        <div
          role="status"
          style={{
            padding: "10px 12px",
            borderRadius: "var(--spark-radius-control)",
            border: "1px solid #a3a3a3",
            background: "#fff",
            color: "#171a1c",
            fontSize: 14,
            lineHeight: 1.4,
          }}
        >
          {otherSessionDraftBanner(otherDraft)}
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button
              type="button"
              disabled={adopting}
              style={{ ...primaryBtn(accent), minHeight: 44, padding: "10px 12px", fontSize: 14 }}
              onClick={() => {
                setAdopting(true);
                void adoptOtherSessionDraft(code, otherDraft.tail, token).then((ok) => {
                  setAdopting(false);
                  if (ok) onDraftAdopted?.();
                  else setErr("Couldn't bring those answers over on this phone.");
                });
              }}
            >
              {adopting ? "Restoring…" : tf(lang, "Restore my answers")}
            </button>
            <button
              type="button"
              disabled={adopting}
              style={{ ...secondaryBtn, minHeight: 44, padding: "10px 12px", fontSize: 14 }}
              onClick={() => setOtherDraft(null)}
            >
              {tf(lang, "Start fresh")}
            </button>
          </div>
        </div>
      ) : null}
      {payableMiles != null && Number.isFinite(payableMiles) ? (
        <div
          style={{
            ...card,
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            color: "#065f46",
          }}
        >
          <strong>Route miles: {formatPayableMiles(payableMiles)}</strong>
          <p style={{ margin: "6px 0 0", fontSize: 13, opacity: 0.9 }}>
            {Number(payableMiles) === 0
              ? "No reimbursable mileage for this shift. You can still bump the Mileage field below if needed."
              : "Pre-filled from Google Maps driving directions through your stops (when available). If construction or detours added distance, bump the Mileage field below before you submit."}
          </p>
        </div>
      ) : null}
      {!isPhotosOnly && storeIdentity ? (
        <div style={{ ...card, scrollMarginTop: 108 }} data-completeness-target="store">
          <h2 style={h2}>{tf(lang, "Store")}</h2>
          <label htmlFor="recap-store-name" style={label}>
            {tf(lang, "Store name")} <span style={{ color: "#ab3a0c" }}>*</span>
          </label>
          <input
            id="recap-store-name"
            style={input}
            placeholder="e.g. Total Wine & More"
            autoComplete="off"
            value={store.name}
            onChange={(e) => setStore((s) => ({ ...s, name: e.target.value }))}
          />
          <label htmlFor="recap-store-number" style={{ ...label, marginTop: 10 }}>
            {tf(lang, "Store #")} <span style={{ color: "#ab3a0c" }}>*</span>
          </label>
          <input
            id="recap-store-number"
            style={{ ...input, opacity: store.noNumber ? 0.45 : 1 }}
            placeholder="e.g. 1234"
            autoComplete="off"
            disabled={store.noNumber}
            value={store.noNumber ? "" : store.number}
            onChange={(e) => setStore((s) => ({ ...s, number: e.target.value }))}
          />
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, marginTop: 8 }}>
            <input
              type="checkbox"
              checked={store.noNumber}
              onChange={(e) => setStore((s) => ({ ...s, noNumber: e.target.checked }))}
            />
            {tf(lang, "No store number (independent store)")}
          </label>
        </div>
      ) : null}
      {!isPhotosOnly && !storeIdentity && storeNumberAsk ? (
        <div style={card}>
          <label htmlFor="recap-store-number" style={h2}>
            {tf(lang, "Store number (optional)")}
          </label>
          <input
            id="recap-store-number"
            style={input}
            placeholder="e.g. 1234"
            autoComplete="off"
            inputMode="numeric"
            maxLength={6}
            aria-describedby="recap-store-number-hint"
            value={store.number}
            onChange={(e) => {
              const number = e.target.value.replace(/\D/g, "");
              setStore((s) => ({ ...s, number }));
            }}
          />
          <p id="recap-store-number-hint" style={{ ...helperText, margin: "6px 0 0" }}>
            {tf(
              lang,
              storeNumberAsk.number
                ? "Spark already has this number. Change it if it's wrong."
                : "It's often on the receipt. Skip it if you're not sure.",
            )}
          </p>
        </div>
      ) : null}
      {!isPhotosOnly ? (
        <Suspense fallback={null}>
          <CoBrandToggleCard
            state={coBrand}
            hostName={brandName}
            accent={accent}
            cardStyle={card}
            headingStyle={h2}
          />
        </Suspense>
      ) : null}
      {hasVoiceQuickFill || hasTallyQuickFill ? (
        <div
          data-testid="recap-quick-fill-bar"
          style={{
            background: "#ffffff",
            border: "1px solid rgba(23, 26, 28, 0.1)",
            borderRadius: "var(--spark-radius-control)",
            padding: "8px 10px",
            boxShadow: "0 1px 2px rgba(23, 26, 28, 0.04)",
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                hasVoiceQuickFill && hasTallyQuickFill
                  ? "repeat(2, minmax(0, 1fr))"
                  : "minmax(0, 1fr)",
              gap: 8,
            }}
          >
            {hasVoiceQuickFill ? (
              <button
                type="button"
                data-testid="quick-fill-voice-toggle"
                aria-expanded={activeQuickFill === "voice"}
                onClick={() => toggleQuickFill("voice")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  minHeight: 44,
                  padding: "0 10px",
                  borderRadius: "var(--spark-radius-control)",
                  border:
                    activeQuickFill === "voice"
                      ? "1.5px solid #171a1c"
                      : "1px solid rgba(23, 26, 28, 0.14)",
                  background: activeQuickFill === "voice" ? "#171a1c" : "#f8f9f9",
                  color: activeQuickFill === "voice" ? "#ffffff" : "#171a1c",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                  touchAction: "manipulation",
                  minWidth: 0,
                }}
              >
                <Mic size={14} strokeWidth={2} aria-hidden style={{ flexShrink: 0 }} />
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {tf(lang, "Voice recap")}
                </span>
                <ChevronDown
                  size={14}
                  strokeWidth={2}
                  aria-hidden
                  style={{
                    flexShrink: 0,
                    transform: activeQuickFill === "voice" ? "rotate(180deg)" : "rotate(0deg)",
                    transition: "transform 160ms ease",
                  }}
                />
              </button>
            ) : null}
            {hasTallyQuickFill ? (
              <button
                type="button"
                data-testid="quick-fill-tally-toggle"
                aria-expanded={activeQuickFill === "tally"}
                onClick={() => toggleQuickFill("tally")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  minHeight: 44,
                  padding: "0 10px",
                  borderRadius: "var(--spark-radius-control)",
                  border:
                    activeQuickFill === "tally"
                      ? "1.5px solid #171a1c"
                      : "1px solid rgba(23, 26, 28, 0.14)",
                  background: activeQuickFill === "tally" ? "#171a1c" : "#f8f9f9",
                  color: activeQuickFill === "tally" ? "#ffffff" : "#171a1c",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                  touchAction: "manipulation",
                  minWidth: 0,
                }}
              >
                <ScanLine size={14} strokeWidth={2} aria-hidden style={{ flexShrink: 0 }} />
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {tf(lang, "Scan tally sheet")}
                </span>
                {tallyPending > 0 ? (
                  <span
                    style={{
                      flexShrink: 0,
                      fontSize: 12,
                      fontWeight: 700,
                      fontVariantNumeric: "tabular-nums",
                      padding: "1px 6px",
                      borderRadius: "var(--spark-radius-control)",
                      background:
                        activeQuickFill === "tally"
                          ? "rgba(255, 255, 255, 0.18)"
                          : "#ecfdf5",
                      color: activeQuickFill === "tally" ? "#ffffff" : "#065f46",
                    }}
                  >
                    {tallyPending}
                  </span>
                ) : null}
                <ChevronDown
                  size={14}
                  strokeWidth={2}
                  aria-hidden
                  style={{
                    flexShrink: 0,
                    transform: activeQuickFill === "tally" ? "rotate(180deg)" : "rotate(0deg)",
                    transition: "transform 160ms ease",
                  }}
                />
              </button>
            ) : null}
          </div>

          {hasVoiceQuickFill && mountedQuickFill.voice ? (
            <div
              className="spark-checkin-quick-fill-panel"
              style={{
                display: activeQuickFill === "voice" ? "block" : "none",
                marginTop: 10,
                paddingTop: 10,
                borderTop: "1px solid rgba(23, 26, 28, 0.08)",
              }}
            >
              <Suspense
                fallback={
                  <p style={{ ...helperText, margin: 0 }}>{tf(lang, "Loading voice recap…")}</p>
                }
              >
                <VoiceRecapCard
                  origin={apiOrigin()}
                  code={code}
                  session={token}
                  accent={accent}
                  onDraft={onVoiceDraft}
                  onTextOnly={onVoiceTextOnly}
                  embedded
                />
              </Suspense>
            </div>
          ) : null}

          {hasTallyQuickFill && (mountedQuickFill.tally || tallyPending > 0) ? (
            <div
              className="spark-checkin-quick-fill-panel"
              style={{
                display: activeQuickFill === "tally" ? "block" : "none",
                marginTop: 10,
                paddingTop: 10,
                borderTop: "1px solid rgba(23, 26, 28, 0.08)",
              }}
            >
              <TallyPhotoCard
                origin={apiOrigin()}
                code={code}
                session={token}
                accent={accent}
                includeProducts={showProductGrid}
                pendingCount={tallyPending}
                onProposals={onTallyProposals}
                onUseAll={acceptAllTally}
                embedded
              />
            </div>
          ) : null}

          {unresolvedProductVoiceConflicts.length > 0 ? (
            <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid rgba(23, 26, 28, 0.08)" }}>
              {unresolvedProductVoiceConflicts.map((c) => {
                const product = (template?.products ?? []).find((p) => p.id === c.id);
                return (
                  <div key={`vp-${c.id}`} style={{ marginTop: 8 }}>
                    <p style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>
                      {product?.name ?? "Product"} count
                    </p>
                    {voiceConflictFor("product", c.id)}
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
      {!isPhotosOnly
        ? template.sections.map((section) => {
        // Mileage moves to the end of the recap (after photos). Skip empty
        // sections that only held mileage fields.
        const fields = section.fields.filter(
          (f) => !isMileageCustomFieldName(f.name) && isFieldShown(f, values),
        );
        if (fields.length === 0) return null;
        const labelBrand =
          coBrand.active.length > 0 &&
          perBrandSections.has(section.name.trim().toLowerCase());
        return (
        <div
          key={section.id}
          style={{ ...card, scrollMarginTop: 108 }}
          data-completeness-target={`section-${section.id}`}
        >
          <h2 style={h2}>{labelBrand ? `${brandName} · ${section.name}` : section.name}</h2>
          {fields.some((f) => isSignatureType(f.type)) ? (
            <p style={{ ...helperText, margin: "6px 0 0" }}>
              {tf(lang, "The store clerk types a first name and last initial, then signs.")}
            </p>
          ) : null}
          <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 4 }}>
            {fields.map((f) => (
              <div key={f.id} data-completeness-target={f.id} style={{ scrollMarginTop: 108 }}>
              <FieldInput
                field={f}
                value={values[f.id]}
                accent={accent}
                onChange={(v) => setVal(f.id, v)}
                onAddPhotos={uploadFiles}
                photos={loosePhotos}
                onRemovePhoto={removePhoto}
                onRetryPhoto={retryOne}
                onKeepPhoto={keepPhotoCheck}
                blockedPhotoIds={blockedReceiptPhotoIds}
                products={template.products}
                sampleQtys={samples}
                onSampleQtyChange={(productId, qty) =>
                  setSamples((s) => ({ ...s, [productId]: qty }))
                }
                qtyContextName={template.name}
                qtyLabel={template.sampleQtyLabel}
                qtyTotalLabel={template.sampleQtyTotalLabel}
                registerCameraTrigger={
                  isPhotoType(f.type) ? registerCameraTrigger : undefined
                }
                cameraTriggerKey="__loose__"
              />
              {voiceMark(f.id)}
              {voiceConflictFor("field", f.id)}
              <RecapCheckFieldNotes
                items={recapCheckItemsForField(checkItems, f.id)}
                confirmedKeys={checkConfirmed}
                onToggleConfirm={toggleCheckConfirmed}
              />
              {f.id === primarySpendFieldId && receiptSpendShown ? (
                <ReceiptSpendProposal
                  proposal={receiptSpendShown}
                  onUse={() => {
                    setVal(f.id, receiptSpendShown.proposedSpend);
                    setDismissedReceiptSig(receiptSpendShown.signature);
                  }}
                  onDismiss={() => setDismissedReceiptSig(receiptSpendShown.signature)}
                />
              ) : tallyFieldShown[f.id] !== undefined ? (
                <TallyProposal
                  value={tallyFieldShown[f.id]}
                  onUse={() => {
                    setVal(f.id, tallyFieldShown[f.id]);
                    dropTally(setTallyFields, f.id);
                  }}
                  onDismiss={() => dropTally(setTallyFields, f.id)}
                />
              ) : null}
              {buckets.length === 0 &&
              isPhotoType(f.type) &&
              isExpenseReceiptBucket(f.name) ? (
                <div style={{ marginTop: 8 }}>
                  <p style={{ ...helperText, fontSize: 12, margin: "0 0 6px" }}>
                    {RECEIPT_PHOTO_TIP}
                  </p>
                  <ReceiptAdvisoryBanners
                    readingCount={
                      loosePhotos.filter((p) => receiptReadingIds.has(p.id)).length
                    }
                    advisories={collectReceiptAdvisories(
                      loosePhotos
                        .map((p) => receiptReads[p.id])
                        .filter((r): r is ReceiptReadResult => r != null),
                      dismissedReceiptAdvisories,
                    )}
                    onDismiss={dismissReceiptAdvisory}
                  />
                </div>
              ) : null}
              </div>
            ))}
          </div>
        </div>
        );
      })
        : null}

      {!isPhotosOnly ? (
        <div data-completeness-target="cobrand" style={{ scrollMarginTop: 108 }}>
        <Suspense fallback={null}>
          <CoBrandSections
          state={coBrand}
          cardStyle={card}
          headingStyle={h2}
          renderField={({ brand, field, value, onChange, sampleQtys, onSampleQtyChange }) => {
            const photoCategory = coBrandPhotoCategory(brand.tenantId, field.id);
            return (
              <FieldInput
                field={field}
                value={value}
                accent={brand.primaryColor || accent}
                onChange={onChange}
                onAddPhotos={(files) => void uploadFiles(files, photoCategory)}
                photos={photos.filter((p) => p.category === photoCategory)}
                onRemovePhoto={removePhoto}
                onRetryPhoto={retryOne}
                onKeepPhoto={keepPhotoCheck}
                products={brand.products}
                sampleQtys={sampleQtys}
                onSampleQtyChange={onSampleQtyChange}
                qtyContextName={brand.name}
                qtyLabel={template.sampleQtyLabel}
                qtyTotalLabel={template.sampleQtyTotalLabel}
                registerCameraTrigger={
                  isPhotoType(field.type) ? registerCameraTrigger : undefined
                }
                cameraTriggerKey={photoCategory}
              />
            );
          }}
        />
        </Suspense>
        </div>
      ) : null}

      {/* Full per-SKU qty grid only when there is no Products Sampled
          multiselect and no Drop-off Locations repeater — LD seeding
          captures cases per stop on that field instead. */}
      {!isPhotosOnly &&
      template.productSamples &&
      template.products.length > 0 &&
      !hasProductsSampledMultiselect &&
      !hasDropOffLocations ? (
        <div style={{ ...card, scrollMarginTop: 108 }} data-completeness-target="section-samples">
          <h2 style={h2}>{tf(lang, "Products sampled")}</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 8 }}>
            {template.products.map((p) => (
              <div key={p.id}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "1 1 160px", minWidth: 0 }}>
                  {p.imageUrl ? (
                    <img
                      src={p.imageUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      style={{ width: 34, height: 34, borderRadius: "var(--spark-radius-control)", objectFit: "cover", flexShrink: 0 }}
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  ) : null}
                  <span style={{ fontSize: 14, fontWeight: 500, minWidth: 0 }}>{p.name}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginLeft: "auto" }}>
                  <QuickCountSteppers
                    compact
                    showReadout={false}
                    value={samples[p.id]}
                    ariaPrefix={p.name}
                    onChange={(next) => setSamples((s) => ({ ...s, [p.id]: next }))}
                  />
                  <input
                    style={{ ...input, width: 76, margin: 0 }}
                    inputMode="numeric"
                    aria-label={`${p.name} samples`}
                    placeholder="0"
                    value={samples[p.id] ?? ""}
                    onChange={(e) => setSamples((s) => ({ ...s, [p.id]: e.target.value }))}
                  />
                </div>
              </div>
              {voiceProductMark(p.id)}
              {voiceConflictFor("product", p.id)}
              {tallyProductShown[p.id] !== undefined ? (
                <TallyProposal
                  value={tallyProductShown[p.id]}
                  onUse={() => {
                    setSamples((s) => ({ ...s, [p.id]: tallyProductShown[p.id] }));
                    dropTally(setTallyProducts, p.id);
                  }}
                  onDismiss={() => dropTally(setTallyProducts, p.id)}
                />
              ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Dynamic per-SKU sales capture (opt-in via template.layout.productSales).
          Automatically lists the flavors sampled in this shift (or full catalog
          when none picked yet) so BAs log per-SKU units sold in 2 taps without
          needing dozens of static template fields. */}
      {!isPhotosOnly && template.productSales && template.products.length > 0 ? (() => {
        const pickedIds = new Set<string>();
        if (hasProductsSampledMultiselect) {
          for (const f of templateFields) {
            if (!isProductsSampledMultiselect(f)) continue;
            const raw = values[f.id];
            if (!Array.isArray(raw)) continue;
            for (const opt of raw) {
              const matched = matchProductForSampleOption(String(opt), template.products);
              if (matched) pickedIds.add(matched.id);
            }
          }
        }
        for (const [pid, qty] of Object.entries(samples)) {
          if (Number(qty) > 0) pickedIds.add(pid);
        }
        for (const [pid, qty] of Object.entries(productSales)) {
          if (Number(qty) > 0) pickedIds.add(pid);
        }
        const activeProducts =
          pickedIds.size > 0
            ? template.products.filter((p) => pickedIds.has(p.id))
            : template.products;
        const totalSoldEntered = activeProducts.reduce((sum, p) => {
          const n = Number(productSales[p.id]);
          return sum + (Number.isFinite(n) && n > 0 ? n : 0);
        }, 0);
        return (
          <div
            style={{ ...card, scrollMarginTop: 108 }}
            data-dynamic-sku-sales="true"
            data-completeness-target={
              !(
                template.productSamples &&
                template.products.length > 0 &&
                !hasProductsSampledMultiselect &&
                !hasDropOffLocations
              )
                ? "section-samples"
                : undefined
            }
          >
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
              <h2 style={h2}>{tf(lang, "Units sold by product")}</h2>
              {totalSoldEntered > 0 ? (
                <span style={{ fontSize: 12, fontWeight: 600, color: "#15803d" }}>
                  Total: {totalSoldEntered.toLocaleString("en-US")} sold
                </span>
              ) : null}
            </div>
            <p style={{ ...helperText, marginTop: 2, marginBottom: 10 }}>
              {pickedIds.size > 0
                ? tf(lang, "Enter units sold for each flavor sampled during this event.")
                : tf(lang, "Select sampled flavors above or enter units sold per product below.")}
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {activeProducts.map((p) => (
                <div
                  key={p.id}
                  style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "1 1 160px", minWidth: 0 }}>
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        style={{ width: 32, height: 32, borderRadius: "var(--spark-radius-control)", objectFit: "cover", flexShrink: 0 }}
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                      />
                    ) : null}
                    <span style={{ fontSize: 14, fontWeight: 500, minWidth: 0 }}>{p.name}</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginLeft: "auto" }}>
                    <QuickCountSteppers
                      compact
                      showReadout={false}
                      value={productSales[p.id]}
                      ariaPrefix={`${p.name} units sold`}
                      onChange={(next) =>
                        setProductSales((prev) => ({ ...prev, [p.id]: next }))
                      }
                    />
                    <input
                      style={{ ...input, width: 76, margin: 0 }}
                      inputMode="numeric"
                      aria-label={`${p.name} units sold`}
                      placeholder="0"
                      value={productSales[p.id] ?? ""}
                      onChange={(e) =>
                        setProductSales((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })() : null}

      {(!isPhotosOnly && !hideEngagementsInput) || (buckets.length === 0 && !hasPhotoField) ? (
      <div style={card}>
        {!isPhotosOnly && !hideEngagementsInput ? (
          <>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <label htmlFor="recap-total-engagements" style={{ ...label, margin: 0 }}>{tf(lang, "Total engagements")}</label>
              <QuickCountSteppers
                compact
                showReadout={false}
                value={engagements}
                ariaPrefix="Total engagements"
                onChange={setEngagements}
              />
            </div>
            <input id="recap-total-engagements" style={input} inputMode="numeric" placeholder="e.g. 120" value={engagements} onChange={(e) => setEngagements(e.target.value)} />
          </>
        ) : null}
        {buckets.length === 0 && !hasPhotoField ? (
          <>
            <label style={{ ...label, marginTop: isPhotosOnly || hideEngagementsInput ? 0 : 10 }}>
              {tf(lang, "Photos")} <span style={{ color: "#ab3a0c" }}>*</span>
            </label>
            <div data-completeness-target="photos" style={{ scrollMarginTop: 108 }}>
              <PhotoGrid
                photos={loosePhotos}
                onAdd={() => libraryRef.current?.click()}
                onTake={() => cameraRef.current?.click()}
                onRemove={removePhoto}
                onRetry={retryOne}
                onKeep={keepPhotoCheck}
                onRetake={(id) => {
                  removePhoto(id);
                  if (cameraRef.current) {
                    cameraRef.current.value = "";
                    cameraRef.current.click();
                  }
                }}
                onReplace={(id) => {
                  removePhoto(id);
                  if (libraryRef.current) {
                    libraryRef.current.value = "";
                    libraryRef.current.click();
                  }
                }}
                accent={accent}
                blockedPhotoIds={blockedReceiptPhotoIds}
                lang={lang}
              />
            </div>
            <PhotoFileInputs
              libraryRef={libraryRef}
              cameraRef={cameraRef}
              onFiles={(files) => void uploadFiles(files)}
            />
          </>
        ) : null}
      </div>
      ) : null}

      {!isPhotosOnly && buckets.length === 0 ? (
        <div style={card}>
          <CorpoCardYesNo
            value={usedCorpoCard}
            accent={accent}
            onChange={setUsedCorpoCard}
          />
        </div>
      ) : null}

      {buckets.length > 0 ? (
        <div style={{ ...card, scrollMarginTop: 108 }} data-completeness-target="section-photos">
          <h2 style={h2}>{tf(lang, "Photos")}</h2>
          <p style={{ color: "#434a4e", fontSize: 13, opacity: 1, margin: "6px 0 0" }}>
            {isPhotosOnly
              ? tf(lang, "Take photos now or choose multiple from your library.")
              : tf(lang, "Put each shot in its own group so they land in the right place on the client report. You can pick multiple from your library.")}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 14 }}>
            {!isPhotosOnly &&
            buckets.length > 0 &&
            !buckets.some((b) => isExpenseReceiptBucket(b.name)) ? (
              <CorpoCardYesNo
                value={usedCorpoCard}
                accent={accent}
                onChange={setUsedCorpoCard}
              />
            ) : null}
            {buckets.map((b) => {
              const bucketPhotos = photos.filter((p) => p.category === b.id);
              const isReceiptBucket = !isPhotosOnly && isExpenseReceiptBucket(b.name);
              const bucketReadingCount = isReceiptBucket
                ? bucketPhotos.filter((p) => receiptReadingIds.has(p.id)).length
                : 0;
              const bucketAdvisories = isReceiptBucket
                ? collectReceiptAdvisories(
                    bucketPhotos
                      .map((p) => receiptReads[p.id])
                      .filter((r): r is ReceiptReadResult => r != null),
                    dismissedReceiptAdvisories,
                  )
                : [];
              return (
              <Fragment key={b.id}>
                {isReceiptBucket &&
                buckets.find((row) => isExpenseReceiptBucket(row.name))?.id ===
                  b.id ? (
                  <CorpoCardYesNo
                    value={usedCorpoCard}
                    accent={accent}
                    onChange={setUsedCorpoCard}
                  />
                ) : null}
                <PhotoBucketZone
                  bucket={b}
                  photos={bucketPhotos}
                  onAdd={uploadFiles}
                  onRemove={removePhoto}
                  onRetry={retryOne}
                  onKeep={keepPhotoCheck}
                  onMovePhoto={buckets.length >= 2 ? movePhoto : undefined}
                  allBuckets={buckets.length >= 2 ? buckets : undefined}
                  accent={accent}
                  collapsible={buckets.length > 1}
                  blockedPhotoIds={isReceiptBucket ? blockedReceiptPhotoIds : undefined}
                  registerCameraTrigger={registerCameraTrigger}
                />
                {isReceiptBucket ? (
                  <ReceiptAdvisoryBanners
                    readingCount={bucketReadingCount}
                    advisories={bucketAdvisories}
                    onDismiss={dismissReceiptAdvisory}
                  />
                ) : null}
                {receiptMissing && receiptNeed?.bucket.id === b.id ? (
                  <p
                    role="status"
                    style={{
                      margin: "-8px 0 0",
                      fontSize: 13,
                      lineHeight: 1.35,
                      color: "#92400e",
                    }}
                  >
                    {receiptNeed.message}
                  </p>
                ) : null}
              </Fragment>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Total mileage — end of the recap (after photos), still required. */}
      {!isPhotosOnly
        ? (() => {
        const mileageFields = template.sections.flatMap((s) =>
          s.fields.filter((f) => isMileageCustomFieldName(f.name)),
        );
        if (mileageFields.length === 0) return null;
        return (
          <div style={{ ...card, scrollMarginTop: 108 }} data-completeness-target="section-mileage">
            <h2 style={h2}>{tf(lang, "Mileage")}</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 4 }}>
              {mileageFields.map((f) =>
                payableMiles != null && Number.isFinite(payableMiles) ? (
                  <div key={f.id} data-completeness-target={f.id} style={{ scrollMarginTop: 108 }}>
                    <label htmlFor={`recap-mileage-${f.id}`} style={label}>
                      {f.name}
                      {f.required ? (
                        <span style={{ color: "#ab3a0c" }}> *</span>
                      ) : null}
                    </label>
                    <input
                      id={`recap-mileage-${f.id}`}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      style={{
                        ...input,
                        background: "#fff",
                        color: "#065f46",
                        fontWeight: 600,
                      }}
                      value={
                        values[f.id] != null && !Array.isArray(values[f.id])
                          ? String(values[f.id])
                          : String(payableMiles)
                      }
                      onChange={(e) => setVal(f.id, e.target.value)}
                    />
                    <p style={{ margin: "6px 0 0", fontSize: 12, color: "#6b7280" }}>
                      Suggested {formatPayableMiles(payableMiles)}. Increase if
                      detours / construction added miles.
                    </p>
                  </div>
                ) : (
                  <div key={f.id} data-completeness-target={f.id} style={{ scrollMarginTop: 108 }}>
                  <FieldInput
                    field={f}
                    value={values[f.id]}
                    accent={accent}
                    onChange={(v) => setVal(f.id, v)}
                    onAddPhotos={uploadFiles}
                    photos={loosePhotos}
                    onRemovePhoto={removePhoto}
                    onRetryPhoto={retryOne}
                    blockedPhotoIds={blockedReceiptPhotoIds}
                    products={template.products}
                    sampleQtys={samples}
                    onSampleQtyChange={(productId, qty) =>
                      setSamples((s) => ({ ...s, [productId]: qty }))
                    }
                    qtyContextName={template.name}
                    qtyLabel={template.sampleQtyLabel}
                    qtyTotalLabel={template.sampleQtyTotalLabel}
                  />
                  </div>
                ),
              )}
            </div>
          </div>
        );
      })()
        : null}

      {uploadingCount > 0 ? (
        <p style={{ color: "#434a4e", textAlign: "center", fontSize: 13, opacity: 1 }} aria-live="polite">
          {formatUploadProgress(uploadProgress)}
        </p>
      ) : null}

      {stallCopy && stalledCount > 0 ? (
        <div style={{ ...card, borderColor: "#ab3a0c" }} aria-live="polite">
          <p style={{ fontSize: 13, margin: 0 }}>{stallCopy}</p>
        </div>
      ) : null}

      {failedCount > 0 ? (
        <div style={{ ...card, borderColor: "#ab3a0c", display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ flex: 1, fontSize: 13 }}>
              {failedCount} photo{failedCount === 1 ? "" : "s"} didn't upload.
              {(() => {
                const reasons = [
                  ...new Set(
                    photos
                      .filter((p) => p.state === "failed" && p.failReason)
                      .map((p) => p.failReason as string),
                  ),
                ];
                if (reasons.length === 1) return ` ${reasons[0]}`;
                if (reasons.includes(UNREADABLE_PHOTO_MESSAGE)) {
                  return " Some didn't stay saved on your phone — tap Remove failed, then take or pick those again.";
                }
                if (reasons.some((r) => /too many|wait a minute/i.test(r))) {
                  return " Too many uploads at once — wait a minute, then tap Retry.";
                }
                return " Tap Retry — or re-pick from your library (JPEG works best if HEIC keeps failing).";
              })()}
              {photos.some((p) => p.state === "failed" && p.autoRetry)
                ? " Retrying automatically…"
                : ""}
            </span>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {photos.some((p) => p.state === "failed" && !p.unrecoverable) ? (
              <button style={{ ...secondaryBtn, flex: 1, padding: "8px 14px", margin: 0 }} onClick={retryFailed}>
                {tf(lang, "Retry")}
              </button>
            ) : null}
            <button style={{ ...secondaryBtn, flex: 1, padding: "8px 14px", margin: 0 }} onClick={removeFailed}>
              {tf(lang, "Remove failed")}
            </button>
          </div>
        </div>
      ) : null}

      <PhotoQualityWarnings
        warnings={Object.values(photoWarnings)}
        onKeep={(photoId) =>
          setPhotoWarnings((prev) => {
            const copy = { ...prev };
            delete copy[photoId];
            return copy;
          })
        }
        onRetake={retakePhoto}
      />

      {!isPhotosOnly ? (
        <>
          <RecapCompletenessChecklist
            items={completenessItems}
            canLeavePhotos={doneCount > 0 || allFailedOffline}
          />

          <RecapCheckNotes
            items={checkItems}
            confirmedKeys={checkConfirmed}
            onToggleConfirm={toggleCheckConfirmed}
            busy={busy}
            onSubmitAsIs={submit}
          />
        </>
      ) : null}

      {err ? <p style={{ ...errText, textAlign: "center" }}>{err}</p> : null}

      <div
        data-testid="recap-sticky-footer"
        data-completeness-target="section-submit"
        style={{
          position: "sticky",
          bottom: 0,
          zIndex: 15,
          display: "flex",
          flexDirection: "column",
          gap: 6,
          marginTop: 4,
          paddingTop: 10,
          paddingBottom: "calc(12px + env(safe-area-inset-bottom, 0px))",
          background: "#ffffff",
          borderTop: "1px solid rgba(23, 26, 28, 0.1)",
        }}
      >
        {isPhotosOnly ? (
          <ActionMorphButton
            style={{
              width: "100%",
              minHeight: 48,
              padding: "12px 14px",
              borderRadius: "var(--spark-radius-control)",
              border: "none",
              background: submitAccentBg,
              color: submitAccentInk,
              fontSize: 15,
              fontWeight: 700,
              cursor: "pointer",
            }}
            onClick={submit}
            disabled={
              busy ||
              (!isOffline &&
                uploadingCount > 0 &&
                doneCount === 0 &&
                offlineQueuedCount === 0)
            }
            phase={submitPhase}
            pendingLabel={tf(lang, "Saving…")}
            successLabel={tf(lang, "Saved")}
          >
            {allFailedOffline || (isOffline && (offlineQueuedCount > 0 || doneCount > 0))
              ? tf(lang, waitLabel)
              : failedCount + uploadingCount > 0 && doneCount > 0
                ? `Save without ${failedCount + uploadingCount} photo${failedCount + uploadingCount === 1 ? "" : "s"}`
                : tf(lang, "Save photos")}
          </ActionMorphButton>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 10,
            }}
          >
            <button
              type="button"
              data-testid="recap-save-draft-btn"
              aria-live="polite"
              onClick={() => {
                const ok = persistDraft(false);
                if (!ok) return;
                setDraftSavedFlash(true);
                if (draftFlashTimerRef.current != null) {
                  window.clearTimeout(draftFlashTimerRef.current);
                }
                draftFlashTimerRef.current = window.setTimeout(() => {
                  setDraftSavedFlash(false);
                  draftFlashTimerRef.current = null;
                }, 2500);
              }}
              disabled={busy}
              style={{
                width: "100%",
                minHeight: 48,
                padding: "12px 14px",
                borderRadius: "var(--spark-radius-control)",
                border: draftSavedFlash
                  ? "1px solid rgba(22, 101, 52, 0.36)"
                  : "1px solid rgba(23, 26, 28, 0.18)",
                background: draftSavedFlash ? "#f0fdf4" : "#e9eced",
                color: draftSavedFlash ? "#166534" : "#171a1c",
                fontSize: 15,
                fontWeight: 700,
                cursor: busy ? "not-allowed" : "pointer",
                transition: "background-color 150ms ease, color 150ms ease, border-color 150ms ease",
              }}
            >
              {draftSavedFlash ? tf(lang, "Saved ✓") : tf(lang, "Save draft")}
            </button>
            <ActionMorphButton
              style={{
                width: "100%",
                minHeight: 48,
                padding: "12px 14px",
                borderRadius: "var(--spark-radius-control)",
                border: "none",
                background: submitAccentBg,
                color: submitAccentInk,
                fontSize: 15,
                fontWeight: 700,
                cursor: "pointer",
              }}
              onClick={submit}
              disabled={
                busy ||
                (!isOffline &&
                  uploadingCount > 0 &&
                  doneCount === 0 &&
                  offlineQueuedCount === 0)
              }
              phase={submitPhase}
              pendingLabel={checking ? tf(lang, "Checking…") : tf(lang, "Submitting…")}
              successLabel={tf(lang, "Submitted")}
            >
              {allFailedOffline || (isOffline && (offlineQueuedCount > 0 || doneCount > 0))
                ? tf(lang, waitLabel)
                : failedCount + uploadingCount > 0 && doneCount > 0
                  ? `Submit without ${failedCount + uploadingCount} photo${failedCount + uploadingCount === 1 ? "" : "s"}`
                  : tf(lang, "Submit recap")}
            </ActionMorphButton>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Multiselect (Products Sampled gets search when the SKU list is long) ──
function MultiselectFieldInput({
  field,
  value,
  onChange,
  products,
  sampleQtys,
  onSampleQtyChange,
  req,
  labelStyle,
  qtyContextName,
  qtyLabel,
  qtyTotalLabel,
}: {
  field: TemplateField;
  value: string | string[] | undefined;
  accent: string;
  onChange: (v: string[]) => void;
  products: TemplateProduct[];
  sampleQtys: Record<string, string>;
  onSampleQtyChange?: (productId: string, qty: string) => void;
  req: ReactNode;
  labelStyle: CSSProperties;
  qtyContextName?: string | null;
  qtyLabel?: string | null;
  qtyTotalLabel?: string | null;
}) {
  const [lang] = useFieldLocale();
  const [skuFilter, setSkuFilter] = useState("");
  const arr = useMemo(() => (Array.isArray(value) ? value : []), [value]);
  const qtyMode =
    isProductsSampledMultiselect(field) &&
    Boolean(onSampleQtyChange) &&
    products.length > 0;
  const qtyUnit = productSampleQtyUnit(qtyContextName ?? field.name, qtyLabel);
  const allChoiceOptions = useMemo(() => {
    const listedSet = new Set(field.options);
    const unlistedSelected = arr.filter(
      (s) => Boolean(s && s.trim()) && !listedSet.has(s),
    );
    return unlistedSelected.length > 0
      ? [...unlistedSelected, ...field.options]
      : field.options;
  }, [field.options, arr]);
  const searchable = allChoiceOptions.length > 24;
  const visibleOptions = useMemo(() => {
    const q = skuFilter.trim().toLowerCase();
    if (!q) return allChoiceOptions;
    return allChoiceOptions.filter((o) => o.toLowerCase().includes(q));
  }, [allChoiceOptions, skuFilter]);

  const toggle = (o: string) => {
    const next = arr.includes(o) ? arr.filter((x) => x !== o) : [...arr, o];
    onChange(next);
    if (!qtyMode || !onSampleQtyChange) return;
    const product = matchProductForSampleOption(o, products);
    if (!product) return;
    if (next.includes(o)) {
      if (sampleQtys[product.id] == null) onSampleQtyChange(product.id, "");
    } else {
      onSampleQtyChange(product.id, "");
    }
  };
  const selectedWithProduct = qtyMode
    ? arr
        .map((o) => {
          const product = matchProductForSampleOption(o, products);
          return product ? { option: o, product } : null;
        })
        .filter((row): row is { option: string; product: TemplateProduct } =>
          Boolean(row),
        )
    : [];
  const qtyTotal = selectedWithProduct.reduce((sum, { product }) => {
    const n = parseInt(sampleQtys[product.id] ?? "", 10);
    return Number.isFinite(n) && n > 0 ? sum + n : sum;
  }, 0);

  return (
    <div>
      <label style={labelStyle}>
        {field.name}
        {req}
      </label>
      {qtyMode ? (
        <p style={{ color: "#434a4e", fontSize: 13, opacity: 1, margin: "4px 0 0" }}>
          {productSampleQtyHelper(qtyContextName ?? field.name, qtyLabel)}
          {searchable ? ` Search filters the list (${arr.length} selected).` : null}
        </p>
      ) : null}
      {searchable ? (
        <>
        <label htmlFor={`checkin-sku-search-${field.id}`} style={{ ...labelStyle, marginTop: 8 }}>
          {tf(lang, "Search SKUs or brand line")}
        </label>
        <input
          id={`checkin-sku-search-${field.id}`}
          style={{ ...input, marginTop: 0 }}
          type="search"
          value={skuFilter}
          onChange={(e) => setSkuFilter(e.target.value)}
          placeholder={tf(lang, "Search SKUs or brand line…")}
          aria-label={tf(lang, "Search SKUs or brand line")}
          enterKeyHint="search"
          autoComplete="off"
        />
        </>
      ) : null}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
        {visibleOptions.map((o) => {
          const on = arr.includes(o);
          return (
            <button
              key={o}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(o)}
              className={`recap-option-chip${on ? " is-selected" : ""}`}
            >
              {o}
            </button>
          );
        })}
      </div>
      {searchable && visibleOptions.length === 0 ? (
        <p style={{ color: "#434a4e", fontSize: 13, opacity: 1, marginTop: 8 }}>
          No SKUs match “{skuFilter.trim()}”.
        </p>
      ) : null}
      {selectedWithProduct.length > 0 ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            marginTop: 12,
          }}
        >
          {qtyLabel ? (
            <div
              style={{
                color: "#434a4e",
                display: "flex",
                justifyContent: "flex-end",
                fontSize: 12,
                fontWeight: 600,
                opacity: 1,
              }}
            >
              <span style={{ width: 88, textAlign: "center" }}>{qtyLabel}</span>
            </div>
          ) : null}
          {selectedWithProduct.map(({ option, product }) => (
            <div
              key={product.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "1 1 160px", minWidth: 0 }}>
                {product.imageUrl ? (
                  <img
                    src={product.imageUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: "var(--spark-radius-control)",
                      objectFit: "cover",
                      flexShrink: 0,
                    }}
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                ) : null}
                <span style={{ fontSize: 14, fontWeight: 500, minWidth: 0 }} title={option}>
                  {product.name}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginLeft: "auto" }}>
                <QuickCountSteppers
                  compact
                  showReadout={false}
                  value={sampleQtys[product.id]}
                  ariaPrefix={`${qtyLabel || qtyUnit} — ${product.name}`}
                  onChange={(next) => onSampleQtyChange?.(product.id, next)}
                />
                <input
                  style={{ ...input, width: 76, margin: 0 }}
                  inputMode="numeric"
                  placeholder={qtyUnit}
                  aria-label={`${qtyLabel || (qtyUnit === "cases" ? "Cases" : "Cans")} — ${product.name}`}
                  value={sampleQtys[product.id] ?? ""}
                  onChange={(e) => onSampleQtyChange?.(product.id, e.target.value)}
                />
              </div>
            </div>
          ))}
          {qtyTotalLabel ? (
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                borderTop: "1px solid rgba(0,0,0,0.1)",
                paddingTop: 8,
                fontSize: 14,
                fontWeight: 600,
              }}
            >
              <span>{qtyTotalLabel}</span>
              <span style={{ width: 88, textAlign: "center" }}>
                {qtyTotal.toLocaleString()}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// ── One template field ───────────────────────────────────────────────────────
function FieldInput({
  field,
  value,
  accent,
  onChange,
  onAddPhotos,
  photos,
  onRemovePhoto,
  onRetryPhoto,
  onKeepPhoto,
  blockedPhotoIds,
  products = [],
  sampleQtys = {},
  onSampleQtyChange,
  qtyContextName,
  qtyLabel,
  qtyTotalLabel,
  registerCameraTrigger,
  cameraTriggerKey,
}: {
  field: TemplateField;
  value: string | string[] | undefined;
  accent: string;
  onChange: (v: string | string[]) => void;
  onAddPhotos: (files: FileList | null) => void;
  photos: Photo[];
  onRemovePhoto: (id: string) => void;
  onRetryPhoto?: (id: string) => void;
  onKeepPhoto?: (id: string) => void;
  blockedPhotoIds?: ReadonlySet<string>;
  products?: TemplateProduct[];
  sampleQtys?: Record<string, string>;
  onSampleQtyChange?: (productId: string, qty: string) => void;
  qtyContextName?: string | null;
  qtyLabel?: string | null;
  qtyTotalLabel?: string | null;
  registerCameraTrigger?: (key: string, trigger: (() => void) | null) => void;
  cameraTriggerKey?: string;
}) {
  const [lang] = useFieldLocale();
  const libraryRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!registerCameraTrigger || !cameraTriggerKey || !isPhotoType(field.type)) {
      return;
    }
    registerCameraTrigger(cameraTriggerKey, () => {
      cameraRef.current?.click();
    });
    return () => registerCameraTrigger(cameraTriggerKey, null);
  }, [registerCameraTrigger, cameraTriggerKey, field.type]);
  const req = field.required ? <span style={{ color: "#ab3a0c" }}> *</span> : null;
  const controlId = `recap-field-${field.id}`;

  if (isDropOffLocationsField(field)) {
    return (
      <Suspense fallback={null}>
        <DropOffLocationsField
          label={field.name}
          value={typeof value === "string" ? value : Array.isArray(value) ? JSON.stringify(value) : ""}
          onChange={(v) => onChange(v)}
          products={products}
          required={field.required}
          theme="checkin"
          accent={accent}
        />
      </Suspense>
    );
  }

  if (isSignatureType(field.type)) {
    return (
      <div data-completeness-target={field.id} style={{ scrollMarginTop: 108 }}>
        <label style={label}>
          {field.name}
          {req}
        </label>
        <Suspense fallback={null}>
          <SignaturePad
            value={typeof value === "string" ? value : ""}
            onChange={(v) => onChange(v)}
          />
        </Suspense>
      </div>
    );
  }

  if (isLetterType(field.type)) {
    const shown = typeof value === "string" ? value : "";
    return (
      <div data-completeness-target={field.id} style={{ scrollMarginTop: 108 }}>
        <label htmlFor={controlId} style={label}>
          {field.name}
          {req}
        </label>
        <input
          id={controlId}
          style={{ ...input, maxWidth: 88, textTransform: "uppercase" }}
          maxLength={1}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          aria-label={field.name}
          value={shown}
          onChange={(e) => onChange(letterValue(e.target.value))}
        />
        <p style={{ ...helperText, margin: "6px 0 0" }}>{tf(lang, "One letter.")}</p>
      </div>
    );
  }

  if (isPhotoType(field.type)) {
    return (
      <div data-completeness-target={field.id} style={{ scrollMarginTop: 108 }}>
        <label style={label}>
          {field.name}
          {req}
        </label>
        <PhotoGrid
          photos={photos}
          onAdd={() => libraryRef.current?.click()}
          onTake={() => cameraRef.current?.click()}
          onRemove={onRemovePhoto}
          onRetry={onRetryPhoto}
          onKeep={onKeepPhoto}
          onRetake={(id) => {
            onRemovePhoto(id);
            cameraRef.current?.click();
          }}
          onReplace={(id) => {
            onRemovePhoto(id);
            libraryRef.current?.click();
          }}
          accent={accent}
          blockedPhotoIds={blockedPhotoIds}
          lang={lang}
        />
        <PhotoFileInputs
          libraryRef={libraryRef}
          cameraRef={cameraRef}
          onFiles={onAddPhotos}
        />
      </div>
    );
  }

  const kind = choiceKind(field.type);
  if (kind === "select") {
    return (
      <div>
        <label htmlFor={controlId} style={label}>
          {field.name}
          {req}
        </label>
        <select id={controlId} style={input} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)}>
          <option value="">{tf(lang, "Choose…")}</option>
          {field.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </div>
    );
  }
  if (kind === "multiselect") {
    return (
      <MultiselectFieldInput
        field={field}
        value={value}
        accent={accent}
        onChange={onChange}
        products={products}
        sampleQtys={sampleQtys}
        onSampleQtyChange={onSampleQtyChange}
        req={req}
        labelStyle={label}
        qtyContextName={qtyContextName}
        qtyLabel={qtyLabel}
        qtyTotalLabel={qtyTotalLabel}
      />
    );
  }

  const isLong = field.type.includes("long") || field.type.includes("area") || field.type.includes("paragraph");
  const isNumber = field.type.includes("number") || field.type.includes("int") || field.type.includes("decimal");
  const example = (field.placeholder || "").trim();
  const hint = isLong ? null : numberHint(field.name, value, { isNumberField: isNumber });
  if (!isLong && isSpendAmountField(field)) {
    return (
      <div>
        <label style={label}>
          {field.name}
          {req}
        </label>
        <SpendAmountInput
          value={typeof value === "string" ? value : ""}
          onChange={(v) => onChange(v)}
          inputStyle={input}
          ariaLabel={field.name}
        />
      </div>
    );
  }
  const showStepper = !isLong && wantsQuickStepper(field.name, isNumber);
  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <label htmlFor={controlId} style={{ ...label, margin: showStepper ? 0 : label.margin }}>
          {field.name}
          {req}
        </label>
        {showStepper ? (
          <QuickCountSteppers
            compact
            showReadout={false}
            value={typeof value === "string" ? value : ""}
            ariaPrefix={field.name}
            onChange={(next) => onChange(next)}
          />
        ) : null}
      </div>
      {isLong ? (
        <textarea
          id={controlId}
          style={{ ...input, minHeight: example ? 120 : 84, resize: "vertical" }}
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
          placeholder={example || undefined}
        />
      ) : (
        <input
          id={controlId}
          style={input}
          // "numeric" on iPhone is a keypad with NO decimal point, which is
          // how a $12.79 price was being entered as 1279.
          inputMode={
            isNumber ? (wantsDecimalKeypad(field.name) ? "decimal" : "numeric") : "text"
          }
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
          placeholder={example || (isNumber ? undefined : undefined)}
        />
      )}
      {hint ? (
        <p
          role="status"
          style={{ margin: "6px 0 0", fontSize: 13, lineHeight: 1.35, color: "#92400e" }}
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}
