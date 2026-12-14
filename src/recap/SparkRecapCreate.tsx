import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Check, Paperclip } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { RecapEventOptionsQuery } from "@/api/queries/RecapEventOptionsQuery";
import { CustomRecapTemplatesWithFieldsQuery } from "@/api/queries/CustomRecapTemplatesWithFieldsQuery";
import { AmbassadorPicker } from "./AmbassadorPicker";
export { AmbassadorPicker };
import type { CustomRecapTemplatesWithFieldsQuery as CustomRecapTemplatesWithFieldsQueryType } from "@/api/queries/__generated__/CustomRecapTemplatesWithFieldsQuery.graphql";
import { useTenantProducts } from "@/hooks/useTenantProducts";
import { CreateRecapMutation } from "@/api/mutations/CreateRecapMutation";
import { CreateCustomRecapMutation } from "@/api/mutations/CreateCustomRecapMutation";
import { ParseConnecteamRecapPdfMutation } from "@/api/mutations/ParseConnecteamRecapPdfMutation";
import type { RecapEventOptionsQuery as RecapEventOptionsQueryType } from "@/api/queries/__generated__/RecapEventOptionsQuery.graphql";
import type { CreateRecapMutation as CreateRecapMutationType } from "@/api/mutations/__generated__/CreateRecapMutation.graphql";
import type { CreateCustomRecapMutation as CreateCustomRecapMutationType } from "@/api/mutations/__generated__/CreateCustomRecapMutation.graphql";
import type { ParseConnecteamRecapPdfMutation as ParseConnecteamRecapPdfMutationType } from "@/api/mutations/__generated__/ParseConnecteamRecapPdfMutation.graphql";
import RecapUploader from "./RecapUploader";
import { FileRecapCategoriesQuery } from "@/api/queries/FileRecapCategoriesQuery";
import type { FileRecapCategoriesQuery as FileRecapCategoriesQueryType } from "@/api/queries/__generated__/FileRecapCategoriesQuery.graphql";
import {
  buildFileRecapCategoryOptions,
  defaultUploadCategoryName,
  isReceiptLikeCategory,
  FALLBACK_FILE_CATEGORY_PHOTOS,
} from "@/recap/fileRecapCategoryOptions";
import { useAlertStore } from "@/store/alertStore";
import { useSparkRole } from "@/hooks/useSparkRole";
import { useAuthStore } from "@/store/authStore";
import { parseLocaleNumber } from "@/utils";
import {
  engagementsFromSamplesGiven,
  templateHasConsumersSampledField,
} from "./engagementsFromSamples";
import {
  catalogSampleOptions,
  extractProductsSampledTypes,
  filterProductsByAllowedTypes,
  isProductsSampledMultiselect,
  matchProductForSampleOption,
  productSampleQtyHelper,
  productSampleQtyUnit,
  sampleOptionSelected,
  splitChoiceOptionsWithUnlisted,
} from "./productsSampledQty";
import {
  isDropOffLocationsField,
  parseDropOffLocations,
  productSamplesFromDropOffs,
  validateDropOffLocationsValue,
} from "./dropOffLocations";
const DropOffLocationsField = lazy(() =>
  import("./DropOffLocationsField").then((m) => ({
    default: m.DropOffLocationsField,
  })),
);
const SignaturePad = lazy(() =>
  import("./SignaturePad").then((m) => ({ default: m.SignaturePad })),
);
import {
  clerkFirstNameError,
  clerkFirstNameValue,
  isLetterType,
  letterValue,
  signatureError,
} from "./retailerSignoff";
import { SpendAmountInput } from "./SpendAmountInput";
import {
  isSpendAmountField,
  spendAmountError,
  spendAmountStored,
} from "./spendAmount";
import { RECEIPT_PHOTO_TIP } from "@/components/pages/checkin/photoBuckets";
import { ReceiptAdvisoryBanners } from "@/components/pages/checkin/ReceiptReadFeedback";
import {
  collectReceiptAdvisories,
  hasMultipleReceiptsAdvisory,
  multipleReceiptSubmitBlock,
  waitBrieflyForReceiptReads,
  type ReceiptReadResult,
} from "@/components/pages/checkin/receiptRead";
import { readReceiptPhotoFile } from "./readReceiptPhotoClient";

type PendingRecapFile = { id: string; blob: string; categoryName: string };

/**
 * Spark v2 — manual recap submission flow.
 *
 *  - BA-driven path: the assigned ambassador picks the shift on the BA
 *    portal / mobile app and lands here pre-scoped to that event. The
 *    `ambassador_id` is set from the current user on the backend.
 *  - Admin-driven path: any admin can land at /recap/create unscoped,
 *    pick the event manually, optionally override the ambassador (so
 *    they can fill in for a BA who can't), and submit.
 *
 *  TEMPLATE-AWARE: tenants on a Custom Recap Template (Girl Beer,
 *  Borjomi, Liquid Death, …) must file against THEIR template — every
 *  section + field the template defines — not the legacy fixed grid.
 *  This form loads the active tenant's CustomRecapTemplate(s) and, when
 *  one is selected, renders its real sections and creates a CustomRecap
 *  (createCustomRecap) with one CustomFieldValue per filled field. The
 *  template picker mirrors ImportConnecteamPdfModal: default to the sole
 *  tenant template, show its client/name, let the admin switch if there
 *  are several. Only tenants with NO template at all fall back to the
 *  legacy fixed `Recap` form below.
 */

const _DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const _MON = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/**
 * Human-readable event date/time for the picker.
 *
 * Input is the stored ISO ("2026-08-22T07:00:00"[+offset]). We parse the
 * Y/M/D/H/M components straight off the string rather than `new Date()`
 * + locale conversion, because the stored time IS the event's local
 * time — running it through the browser's timezone would shift it (the
 * same class of bug as the recap-edit DST fix). Output:
 *   "Sat, Aug 22 2026 · 7:00 AM"  (or just the date if no time present)
 */
function fmtEventWhen(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(iso);
  if (!m) return iso;
  const year = +m[1];
  const month = +m[2];
  const day = +m[3];
  const dow = new Date(year, month - 1, day).getDay();
  let label = `${_DOW[dow] ?? ""}, ${_MON[month - 1] ?? ""} ${day} ${year}`;
  if (m[4] != null) {
    let h = +m[4];
    const ampm = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    label += ` · ${h}:${m[5]} ${ampm}`;
  }
  return label;
}

// Field-type → input kind. Field-type names are lowercased by convention
// (text / number / image / longtext); match case-insensitively and treat
// anything unknown as single-line text.
type SelectedEvent =
  NonNullable<
    NonNullable<RecapEventOptionsQueryType["response"]["recapEventOptions"]>["edges"][number]
  >["node"];

type TemplateNode = NonNullable<
  NonNullable<
    CustomRecapTemplatesWithFieldsQueryType["response"]["customRecapTemplates"]
  >["edges"][number]
>["node"];

type TemplateField = NonNullable<TemplateNode["customField"]>[number];

function fieldKind(
  field: TemplateField,
): "text" | "number" | "longtext" | "image" | "select" | "multiselect" | "signature" | "letter" {
  const name = (field?.customFieldType?.name ?? "").toLowerCase();
  if (name === "signature") return "signature";
  if (name === "letter") return "letter";
  if (name === "multiselect" || name.includes("multiselect")) return "multiselect";
  if (name === "select" || name.includes("dropdown")) return "select";
  if (name.includes("image") || name.includes("photo") || name.includes("img"))
    return "image";
  if (name.includes("number") || name.includes("numeric") || name === "int")
    return "number";
  if (name.includes("long") || name.includes("textarea") || name.includes("paragraph"))
    return "longtext";
  return "text";
}

function isCustomFieldEmpty(field: TemplateField, raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (fieldKind(field) === "multiselect") {
    try {
      const parsed = JSON.parse(trimmed);
      return !Array.isArray(parsed) || parsed.length === 0;
    } catch {
      return false;
    }
  }
  return false;
}

const RECAP_CREATE_DRAFT_PREFIX = "spark:recap-create-draft:v1";
const RECAP_CREATE_DRAFT_TTL_MS = 14 * 24 * 60 * 60 * 1000;

interface RecapCreateDraft {
  savedAt: number;
  fieldValues: Record<string, string>;
  sampleQtys: Record<string, string>;
  totalEngagements: string;
  corpoCardUsed: boolean;
  totalConsumer: string;
  firstTime: string;
  brandAware: string;
  willing: string;
  notWilling: string;
  productsSold: string;
  productsSoldManual: boolean;
  totalCansSold: string;
  totalPacksSold: string;
  accountSpend: string;
  trafficDescription: string;
  competitivePresence: string;
  quotes: string;
  feedback: string;
  demographics: string;
  positiveStories: string;
  reasonsToDecline: string;
  doDifferently: string;
  accountNotes: string;
  fillingForOther: boolean;
  ambassadorOverride: string;
  ambassadorDisplayName: string;
  externalBaName: string;
}

function buildRecapCreateDraftKey(
  tenantId: string | null | undefined,
  eventKey: string | null | undefined,
  templateKey: string | null | undefined,
): string {
  return `${RECAP_CREATE_DRAFT_PREFIX}:${tenantId || "default"}:${eventKey || "no-event"}:${templateKey || "legacy"}`;
}

function readRecapCreateDraft(key: string): RecapCreateDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RecapCreateDraft>;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.savedAt !== "number" ||
      Date.now() - parsed.savedAt > RECAP_CREATE_DRAFT_TTL_MS
    ) {
      window.localStorage.removeItem(key);
      return null;
    }
    return {
      savedAt: parsed.savedAt,
      fieldValues:
        parsed.fieldValues && typeof parsed.fieldValues === "object"
          ? parsed.fieldValues
          : {},
      sampleQtys:
        parsed.sampleQtys && typeof parsed.sampleQtys === "object"
          ? parsed.sampleQtys
          : {},
      totalEngagements: typeof parsed.totalEngagements === "string" ? parsed.totalEngagements : "",
      corpoCardUsed: Boolean(parsed.corpoCardUsed),
      totalConsumer: typeof parsed.totalConsumer === "string" ? parsed.totalConsumer : "",
      firstTime: typeof parsed.firstTime === "string" ? parsed.firstTime : "",
      brandAware: typeof parsed.brandAware === "string" ? parsed.brandAware : "",
      willing: typeof parsed.willing === "string" ? parsed.willing : "",
      notWilling: typeof parsed.notWilling === "string" ? parsed.notWilling : "",
      productsSold: typeof parsed.productsSold === "string" ? parsed.productsSold : "",
      productsSoldManual: Boolean(parsed.productsSoldManual),
      totalCansSold: typeof parsed.totalCansSold === "string" ? parsed.totalCansSold : "",
      totalPacksSold: typeof parsed.totalPacksSold === "string" ? parsed.totalPacksSold : "",
      accountSpend: typeof parsed.accountSpend === "string" ? parsed.accountSpend : "",
      trafficDescription: typeof parsed.trafficDescription === "string" ? parsed.trafficDescription : "",
      competitivePresence: typeof parsed.competitivePresence === "string" ? parsed.competitivePresence : "",
      quotes: typeof parsed.quotes === "string" ? parsed.quotes : "",
      feedback: typeof parsed.feedback === "string" ? parsed.feedback : "",
      demographics: typeof parsed.demographics === "string" ? parsed.demographics : "",
      positiveStories: typeof parsed.positiveStories === "string" ? parsed.positiveStories : "",
      reasonsToDecline: typeof parsed.reasonsToDecline === "string" ? parsed.reasonsToDecline : "",
      doDifferently: typeof parsed.doDifferently === "string" ? parsed.doDifferently : "",
      accountNotes: typeof parsed.accountNotes === "string" ? parsed.accountNotes : "",
      fillingForOther: Boolean(parsed.fillingForOther),
      ambassadorOverride: typeof parsed.ambassadorOverride === "string" ? parsed.ambassadorOverride : "",
      ambassadorDisplayName: typeof parsed.ambassadorDisplayName === "string" ? parsed.ambassadorDisplayName : "",
      externalBaName: typeof parsed.externalBaName === "string" ? parsed.externalBaName : "",
    };
  } catch {
    return null;
  }
}

function writeRecapCreateDraft(key: string, draft: RecapCreateDraft): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

function clearRecapCreateDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage quota/privacy restrictions.
  }
}

const invalidHighlightTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

function highlightInvalidElement(el: HTMLElement | null): void {
  if (!el) return;
  const prior = invalidHighlightTimers.get(el);
  if (prior) clearTimeout(prior);
  const prevBoxShadow = el.style.boxShadow;
  const prevTransition = el.style.transition;
  const prevRadius = el.style.borderRadius;
  el.style.transition = "box-shadow 180ms ease";
  el.style.boxShadow = "0 0 0 2px #ef5a2a";
  if (!prevRadius) el.style.borderRadius = "12px";
  el.setAttribute("data-validation-highlight", "true");
  const timer = setTimeout(() => {
    el.style.boxShadow = prevBoxShadow;
    el.style.transition = prevTransition;
    el.style.borderRadius = prevRadius;
    el.removeAttribute("data-validation-highlight");
    invalidHighlightTimers.delete(el);
  }, 2200);
  invalidHighlightTimers.set(el, timer);
}

function scrollToInvalidField(fieldKey: string): void {
  if (typeof document === "undefined") return;
  let el: HTMLElement | null = null;
  for (const node of document.querySelectorAll<HTMLElement>("[data-recap-field]")) {
    if (node.getAttribute("data-recap-field") === fieldKey) {
      el = node;
      break;
    }
  }
  if (!el) return;
  if (typeof el.scrollIntoView === "function") {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  highlightInvalidElement(el);
  const focusable = el.querySelector<HTMLElement>(
    "input:not([disabled]):not([type='hidden']), textarea:not([disabled]), select:not([disabled]), button:not([disabled])",
  );
  if (focusable && typeof focusable.focus === "function") {
    focusable.focus({ preventScroll: true });
  }
}

export default function SparkRecapCreate() {
  const navigate = useNavigate();
  const showAlert = useAlertStore((s) => s.showAlert);
  const { isAdmin } = useSparkRole();
  // Active tenant from the dashboard's tenant picker. The event picker
  // MUST scope to this — otherwise an Ignite admin (unrestricted role)
  // viewing the Girl Beer dashboard sees EVERY tenant's events in the
  // dropdown and can file a recap against another client's event
  // (Kyle hit this: selecting a Liquid Death "Valero Grand Opening"
  // while in the GB dashboard). Clients are already scoped server-side
  // to their own tenant; this closes the admin-side footgun by passing
  // the selected tenant so the events resolver filters to it.
  const { tenantId } = useAuthStore();
  const [params] = useSearchParams();
  const presetEventUuid = params.get("event");

  // When arriving from a deep link (e.g. Missing Recap → "File now"), the
  // caller seeds `q` with the event name so the target event is in the
  // loaded page and the uuid pre-select below can find it — even for
  // tenants whose event list exceeds the page size.
  const [eventQ, setEventQ] = useState(params.get("q") ?? "");
  // Defer the value that drives the query so the <input> updates on every
  // keystroke while the (suspending) events refetch runs as a transition.
  // Without this, each keystroke changed the query var → useLazyLoadQuery
  // suspended → the input unmounted → focus was lost after one letter.
  const deferredEventQ = useDeferredValue(eventQ);
  // Recap-form event picker. Uses the dedicated `recapEventOptions`
  // query, NOT the general `events` query: the backend hard-scopes this
  // one to the active tenant and returns nothing when no tenant is in
  // scope, so the picker can't leak another client's events even if
  // `tenantId` is somehow empty. We still pass tenantId so staff get
  // their currently-selected dashboard tenant.
  const eventsData = useLazyLoadQuery<RecapEventOptionsQueryType>(
    RecapEventOptionsQuery,
    {
      first: 200,
      q: deferredEventQ || null,
      tenantId: tenantId || null,
    },
    { fetchPolicy: "store-or-network" },
  );
  const events = useMemo(
    () =>
      (eventsData.recapEventOptions?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => !!n),
    [eventsData],
  );

  // Auto-select if the URL gave us an event uuid
  const initialEvent = presetEventUuid
    ? events.find((e) => e.uuid === presetEventUuid) ?? null
    : null;
  const [selectedEvent, setSelectedEvent] = useState<SelectedEvent | null>(
    initialEvent,
  );

  // Active-tenant custom templates WITH their full field structure. The
  // server scopes this to the active tenant, so an empty list means this
  // tenant files via the legacy fixed form (fallback below).
  const templatesData = useLazyLoadQuery<CustomRecapTemplatesWithFieldsQueryType>(
    CustomRecapTemplatesWithFieldsQuery,
    { first: 50, filters: tenantId ? { tenantId } : null },
    { fetchPolicy: "store-or-network" },
  );
  const templates = useMemo(
    () =>
      (templatesData?.customRecapTemplates?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n)),
    [templatesData],
  );

  const [templateId, setTemplateId] = useState<string | null>(null);
  // Default + guard the template selection against the ACTIVE tenant's
  // templates (mirror of ImportConnecteamPdfModal):
  //   * auto-pick when the tenant has exactly one template;
  //   * if the selected id is no longer in the freshly loaded list (the
  //     admin switched dashboard tenant), clear it then re-auto-pick.
  useEffect(() => {
    const ids = templates.map((t) => String(t.id));
    if (templateId && !ids.includes(templateId)) {
      setTemplateId(ids.length === 1 ? ids[0] : null);
      return;
    }
    if (!templateId && templates.length === 1) {
      setTemplateId(ids[0]);
    }
  }, [templates, templateId]);

  const selectedTemplate = useMemo(
    () => templates.find((t) => String(t.id) === templateId) ?? null,
    [templates, templateId],
  );
  const hideEngagementsInput = templateHasConsumersSampledField(
    (selectedTemplate?.customField ?? [])
      .filter((f): f is NonNullable<typeof f> => Boolean(f))
      .map((f) => ({ name: f.name })),
  );

  // ─── Legacy fixed-form state (fallback for non-template tenants) ──
  // Numbers
  const [totalConsumer, setTotalConsumer] = useState("");
  const [firstTime, setFirstTime] = useState("");
  const [brandAware, setBrandAware] = useState("");
  const [willing, setWilling] = useState("");
  const [notWilling, setNotWilling] = useState("");
  const [productsSold, setProductsSold] = useState("");
  const [totalCansSold, setTotalCansSold] = useState("");
  const [totalPacksSold, setTotalPacksSold] = useState("");
  // Tracks whether productsSold was set by the auto-calc (Cans + Packs)
  // or typed manually. We only auto-write when the user hasn't touched
  // it themselves — once they edit Products Sold by hand we stop
  // clobbering their value.
  const [productsSoldManual, setProductsSoldManual] = useState(false);
  const [accountSpend, setAccountSpend] = useState("");
  const [trafficDescription, setTrafficDescription] = useState("");
  const [competitivePresence, setCompetitivePresence] = useState("");

  // Consumer voice
  const [quotes, setQuotes] = useState("");
  const [feedback, setFeedback] = useState("");
  const [demographics, setDemographics] = useState("");
  const [positiveStories, setPositiveStories] = useState("");
  const [reasonsToDecline, setReasonsToDecline] = useState("");

  // Account feedback
  const [doDifferently, setDoDifferently] = useState("");
  const [accountNotes, setAccountNotes] = useState("");
  // Corporate-card-used toggle. A native boolean on both Recap (legacy) and
  // CustomRecap (custom flow) — shared by both submit paths below.
  const [corpoCardUsed, setCorpoCardUsed] = useState(false);
  // Total engagements — a native int field on CustomRecap. Kept MANUAL for
  // now (no auto-compute) so the BA/admin can enter it on the custom flow;
  // raw string so the input stays controlled, coerced to int on submit.
  const [totalEngagements, setTotalEngagements] = useState("");

  // ─── Custom-template field values (keyed by CustomField id) ───────
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const clearFieldError = useCallback((key: string) => {
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);
  const setFieldValue = (id: string, v: string) => {
    setFieldValues((prev) => ({ ...prev, [id]: v }));
    clearFieldError(id);
  };

  // ─── Per-SKU "products sampled" units (keyed by Product id) ───────
  // Only meaningful when the selected template's productSamples flag is
  // on (Liquid Death, …). Quantities are kept as raw strings so the
  // input stays controlled; on submit we coerce to int and drop blanks /
  // zeros, sending one ProductSampleInput {productId, quantity} per SKU
  // the BA actually handed out. Mirrors RecapCustomView's read-only
  // Product Samples card (product + quantity distributed).
  const [sampleQtys, setSampleQtys] = useState<Record<string, string>>({});
  const setSampleQty = (productId: string, v: string) =>
    setSampleQtys((prev) => ({ ...prev, [productId]: v }));

  // Files — each blob tagged with a tenant FileRecapCategory NAME so Torch
  // "Product Spend" (and any other bucket) is targetable, not just the
  // classic Sampling photos / Receipts pair.
  const [pendingFiles, setPendingFiles] = useState<PendingRecapFile[]>([]);
  const pendingFilesRef = useRef<PendingRecapFile[]>([]);
  pendingFilesRef.current = pendingFiles;
  const fileSeqRef = useRef(0);
  const filesCardRef = useRef<HTMLDivElement | null>(null);

  // Pre-submit receipt OCR scan + one-receipt-per-photo blocker, mirroring
  // walk-up check-in so logged-in uploads enforce the exact same rule.
  const [receiptReads, setReceiptReads] = useState<Record<string, ReceiptReadResult>>({});
  const receiptReadsRef = useRef<Record<string, ReceiptReadResult>>({});
  receiptReadsRef.current = receiptReads;
  const receiptReadPendingRef = useRef<Map<string, Promise<void>>>(new Map());
  const [receiptReadingIds, setReceiptReadingIds] = useState<Set<string>>(() => new Set());
  const [dismissedReceiptAdvisories, setDismissedReceiptAdvisories] = useState<Set<string>>(
    () => new Set(),
  );
  const [checkingReceiptsOnSubmit, setCheckingReceiptsOnSubmit] = useState(false);

  const dismissReceiptAdvisory = (key: string) =>
    setDismissedReceiptAdvisories((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });

  const startReceiptRead = (
    id: string,
    file: File | undefined,
    blobName?: string | null,
  ) => {
    if (!file || !file.type.startsWith("image/")) return;
    setReceiptReadingIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    const task = (async () => {
      try {
        const result = await readReceiptPhotoFile({
          file,
          eventId: selectedEvent?.id ?? null,
          blobName: blobName ?? null,
        });
        if (!pendingFilesRef.current.some((item) => item.id === id)) return;
        receiptReadsRef.current = { ...receiptReadsRef.current, [id]: result };
        setReceiptReads((prev) => ({ ...prev, [id]: result }));
      } finally {
        setReceiptReadingIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    })();
    receiptReadPendingRef.current.set(id, task);
    void task.finally(() => {
      if (receiptReadPendingRef.current.get(id) === task) {
        receiptReadPendingRef.current.delete(id);
      }
    });
  };

  const removePendingFile = (id: string) => {
    const next = pendingFilesRef.current.filter((item) => item.id !== id);
    pendingFilesRef.current = next;
    setPendingFiles(next);
    receiptReadPendingRef.current.delete(id);
    setReceiptReads((prev) => {
      if (!(id in prev)) return prev;
      const copy = { ...prev };
      delete copy[id];
      receiptReadsRef.current = copy;
      return copy;
    });
    setReceiptReadingIds((prev) => {
      if (!prev.has(id)) return prev;
      const copy = new Set(prev);
      copy.delete(id);
      return copy;
    });
  };

  const ensureNoMultipleReceiptBlock = async (): Promise<boolean> => {
    const offlineNow =
      typeof navigator !== "undefined" && navigator.onLine === false;
    if (!offlineNow && receiptReadPendingRef.current.size > 0) {
      setCheckingReceiptsOnSubmit(true);
      try {
        await waitBrieflyForReceiptReads(receiptReadPendingRef.current.values());
      } finally {
        setCheckingReceiptsOnSubmit(false);
      }
    }
    const block = multipleReceiptSubmitBlock(
      pendingFilesRef.current,
      receiptReadsRef.current,
    );
    if (block) {
      showAlert(block.message, "error");
      filesCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      highlightInvalidElement(filesCardRef.current);
      return false;
    }
    return true;
  };

  const activeReceiptAdvisories = useMemo(
    () =>
      collectReceiptAdvisories(
        pendingFiles
          .map((f) => receiptReads[f.id])
          .filter((r): r is ReceiptReadResult => r != null),
        dismissedReceiptAdvisories,
      ),
    [pendingFiles, receiptReads, dismissedReceiptAdvisories],
  );
  const receiptReadingCount = useMemo(
    () => pendingFiles.filter((f) => receiptReadingIds.has(f.id)).length,
    [pendingFiles, receiptReadingIds],
  );
  const [uploadCategory, setUploadCategory] = useState(
    FALLBACK_FILE_CATEGORY_PHOTOS,
  );
  const categoriesData = useLazyLoadQuery<FileRecapCategoriesQueryType>(
    FileRecapCategoriesQuery,
    { filters: { tenantId: tenantId || "0" } },
    { fetchPolicy: "store-and-network" },
  );
  const fileCategoryOptions = useMemo(
    () =>
      buildFileRecapCategoryOptions(
        categoriesData.fileRecapCategories.edges.map((e) => e?.node),
      ),
    [categoriesData],
  );
  useEffect(() => {
    setUploadCategory((prev) => {
      if (fileCategoryOptions.some((o) => o.name === prev)) return prev;
      return defaultUploadCategoryName(fileCategoryOptions);
    });
  }, [fileCategoryOptions]);

  // Admin-only ambassador override (Relay-encoded global id, not uuid —
  // the createRecap mutation runs ambassadorId through resolve_id_to_int
  // which only accepts globalIds or pure digit strings). BA flow leaves
  // blank → backend pulls ambassador from auth.user. Display name is
  // stored alongside so we render a "selected BA" chip without re-querying.
  const [ambassadorOverride, setAmbassadorOverride] = useState("");
  const [ambassadorDisplayName, setAmbassadorDisplayName] = useState("");
  // Free-text "external" BA name for a worker who isn't in Spark yet
  // (sub-contractor, one-off helper, not-yet-onboarded BA). Set instead
  // of ambassadorOverride; submitted as externalBaName. A picked/created
  // real BA always clears this (ambassador wins server-side too).
  const [externalBaName, setExternalBaName] = useState("");
  const [fillingForOther, setFillingForOther] = useState(false);

  // ─── SSR-safe localStorage draft autosave & beforeunload dirty guard ──
  const draftKey = useMemo(
    () =>
      buildRecapCreateDraftKey(
        tenantId,
        selectedEvent?.uuid ?? presetEventUuid,
        templateId,
      ),
    [tenantId, selectedEvent?.uuid, presetEventUuid, templateId],
  );
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const hydratedDraftKeyRef = useRef<string | null>(null);
  const submittedSuccessfullyRef = useRef(false);

  const isDirty = useMemo(() => {
    const hasCustomVal = Object.values(fieldValues).some((v) => {
      const t = v.trim();
      return t !== "" && t !== "[]";
    });
    const hasSampleQty = Object.values(sampleQtys).some((v) => v.trim() !== "");
    return Boolean(
      hasCustomVal ||
        hasSampleQty ||
        pendingFiles.length > 0 ||
        totalEngagements.trim() ||
        corpoCardUsed ||
        totalConsumer.trim() ||
        firstTime.trim() ||
        brandAware.trim() ||
        willing.trim() ||
        notWilling.trim() ||
        productsSold.trim() ||
        totalCansSold.trim() ||
        totalPacksSold.trim() ||
        accountSpend.trim() ||
        trafficDescription.trim() ||
        competitivePresence.trim() ||
        quotes.trim() ||
        feedback.trim() ||
        demographics.trim() ||
        positiveStories.trim() ||
        reasonsToDecline.trim() ||
        doDifferently.trim() ||
        accountNotes.trim() ||
        fillingForOther ||
        ambassadorOverride ||
        externalBaName.trim(),
    );
  }, [
    fieldValues,
    sampleQtys,
    pendingFiles.length,
    totalEngagements,
    corpoCardUsed,
    totalConsumer,
    firstTime,
    brandAware,
    willing,
    notWilling,
    productsSold,
    totalCansSold,
    totalPacksSold,
    accountSpend,
    trafficDescription,
    competitivePresence,
    quotes,
    feedback,
    demographics,
    positiveStories,
    reasonsToDecline,
    doDifferently,
    accountNotes,
    fillingForOther,
    ambassadorOverride,
    externalBaName,
  ]);
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  // Hydrate saved draft once per tenant + event/template key.
  useEffect(() => {
    if (hydratedDraftKeyRef.current === draftKey) return;
    hydratedDraftKeyRef.current = draftKey;
    const saved = readRecapCreateDraft(draftKey);
    if (!saved) return;
    setFieldValues(saved.fieldValues);
    setSampleQtys(saved.sampleQtys);
    setTotalEngagements(saved.totalEngagements);
    setCorpoCardUsed(saved.corpoCardUsed);
    setTotalConsumer(saved.totalConsumer);
    setFirstTime(saved.firstTime);
    setBrandAware(saved.brandAware);
    setWilling(saved.willing);
    setNotWilling(saved.notWilling);
    setProductsSold(saved.productsSold);
    setProductsSoldManual(saved.productsSoldManual);
    setTotalCansSold(saved.totalCansSold);
    setTotalPacksSold(saved.totalPacksSold);
    setAccountSpend(saved.accountSpend);
    setTrafficDescription(saved.trafficDescription);
    setCompetitivePresence(saved.competitivePresence);
    setQuotes(saved.quotes);
    setFeedback(saved.feedback);
    setDemographics(saved.demographics);
    setPositiveStories(saved.positiveStories);
    setReasonsToDecline(saved.reasonsToDecline);
    setDoDifferently(saved.doDifferently);
    setAccountNotes(saved.accountNotes);
    setFillingForOther(saved.fillingForOther);
    setAmbassadorOverride(saved.ambassadorOverride);
    setAmbassadorDisplayName(saved.ambassadorDisplayName);
    setExternalBaName(saved.externalBaName);
    setDraftSavedAt(saved.savedAt);
    setDraftRestored(true);
  }, [draftKey]);

  // Debounced autosave to localStorage whenever form fields change.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (submittedSuccessfullyRef.current) return;
    if (hydratedDraftKeyRef.current !== draftKey) return;
    if (!isDirty) {
      clearRecapCreateDraft(draftKey);
      setDraftSavedAt(null);
      setDraftRestored(false);
      return;
    }
    const timer = window.setTimeout(() => {
      if (submittedSuccessfullyRef.current) return;
      const now = Date.now();
      const ok = writeRecapCreateDraft(draftKey, {
        savedAt: now,
        fieldValues,
        sampleQtys,
        totalEngagements,
        corpoCardUsed,
        totalConsumer,
        firstTime,
        brandAware,
        willing,
        notWilling,
        productsSold,
        productsSoldManual,
        totalCansSold,
        totalPacksSold,
        accountSpend,
        trafficDescription,
        competitivePresence,
        quotes,
        feedback,
        demographics,
        positiveStories,
        reasonsToDecline,
        doDifferently,
        accountNotes,
        fillingForOther,
        ambassadorOverride,
        ambassadorDisplayName,
        externalBaName,
      });
      if (ok) {
        setDraftSavedAt(now);
        setDraftRestored(false);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    draftKey,
    isDirty,
    fieldValues,
    sampleQtys,
    totalEngagements,
    corpoCardUsed,
    totalConsumer,
    firstTime,
    brandAware,
    willing,
    notWilling,
    productsSold,
    productsSoldManual,
    totalCansSold,
    totalPacksSold,
    accountSpend,
    trafficDescription,
    competitivePresence,
    quotes,
    feedback,
    demographics,
    positiveStories,
    reasonsToDecline,
    doDifferently,
    accountNotes,
    fillingForOther,
    ambassadorOverride,
    ambassadorDisplayName,
    externalBaName,
  ]);

  // Warn before closing or reloading when unsaved changes exist.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onBeforeUnload = (ev: BeforeUnloadEvent) => {
      if (!isDirtyRef.current || submittedSuccessfullyRef.current) return;
      ev.preventDefault();
      ev.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  const clearDraftOnSubmitSuccess = useCallback(() => {
    submittedSuccessfullyRef.current = true;
    clearRecapCreateDraft(draftKey);
    const noEventFallback = buildRecapCreateDraftKey(tenantId, null, templateId);
    if (noEventFallback !== draftKey) clearRecapCreateDraft(noEventFallback);
    setDraftSavedAt(null);
    setDraftRestored(false);
  }, [draftKey, tenantId, templateId]);

  const [commit, inFlight] = useMutation<CreateRecapMutationType>(CreateRecapMutation);
  const [commitCustom, customInFlight] =
    useMutation<CreateCustomRecapMutationType>(CreateCustomRecapMutation);

  // Connecteam PDF → form pre-fill (admin convenience). Read-only on the
  // backend: scrapes the PDF and maps its labels onto these form fields.
  // The admin reviews/edits the pre-filled values, then submits normally.
  const [parseCommit, parsing] =
    useMutation<ParseConnecteamRecapPdfMutationType>(
      ParseConnecteamRecapPdfMutation,
    );

  // Locale-tolerant parse so "96,63" (comma decimal) doesn't become NaN.
  const num = (s: string): number | null => parseLocaleNumber(s);

  // Apply a parsed Connecteam PDF to the form. Only overwrites a field
  // when the parser actually found a value for it — so re-importing or
  // importing after some manual entry never blanks out what's there.
  const applyParsedConnecteam = (
    r: ParseConnecteamRecapPdfMutationType["response"]["parseConnecteamRecapPdf"],
  ) => {
    const set = (v: string | null | undefined, fn: (s: string) => void) => {
      if (v != null && v !== "") fn(v);
    };
    set(r.totalConsumer, setTotalConsumer);
    set(r.firstTime, setFirstTime);
    set(r.brandAware, setBrandAware);
    set(r.willing, setWilling);
    set(r.notWilling, setNotWilling);
    set(r.totalCansSold, setTotalCansSold);
    set(r.totalPacksSold, setTotalPacksSold);
    // Products Sold: prefer the PDF's explicit figure (mark it manual so
    // the Cans+Packs auto-calc doesn't clobber it). If the PDF only gave
    // cans/packs, seed Products Sold from their sum but leave it on
    // auto-calc so later edits keep flowing through.
    if (r.productsSold != null && r.productsSold !== "") {
      setProductsSold(r.productsSold);
      setProductsSoldManual(true);
    } else if (
      (r.totalCansSold && r.totalCansSold !== "") ||
      (r.totalPacksSold && r.totalPacksSold !== "")
    ) {
      const cansN = parseLocaleNumber(r.totalCansSold ?? "") ?? 0;
      const packsN = parseLocaleNumber(r.totalPacksSold ?? "") ?? 0;
      setProductsSold(String(cansN + packsN));
    }
    set(r.accountSpend, setAccountSpend);
    set(r.trafficDescription, setTrafficDescription);
    set(r.competitivePresence, setCompetitivePresence);
    set(r.quotes, setQuotes);
    set(r.feedback, setFeedback);
    set(r.demographics, setDemographics);
    set(r.positiveStories, setPositiveStories);
    set(r.reasonsToDecline, setReasonsToDecline);
    set(r.doDifferently, setDoDifferently);
    set(r.accountNotes, setAccountNotes);
  };

  const onPickConnecteamPdf = (file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      showAlert("File must be a PDF.", "warning");
      return;
    }
    if (parsing) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      // data:application/pdf;base64,<...>  →  strip the prefix.
      const comma = dataUrl.indexOf(",");
      if (comma < 0) {
        showAlert("Couldn't read the PDF — try a different file.", "error");
        return;
      }
      parseCommit({
        variables: { input: { pdfBase64: dataUrl.slice(comma + 1) } },
        onCompleted: (res) => {
          const r = res.parseConnecteamRecapPdf;
          if (!r?.success) {
            showAlert(r?.message ?? "Couldn't read the Connecteam PDF.", "error");
            return;
          }
          applyParsedConnecteam(r);
          showAlert(
            r.message ||
              `Imported ${r.matchedCount} field(s) — review before submitting.`,
            "success",
          );
        },
        onError: (err) =>
          showAlert(`Connecteam parse failed: ${err.message}`, "error"),
      });
    };
    reader.onerror = () =>
      showAlert("Couldn't read the PDF — try a different file.", "error");
    reader.readAsDataURL(file);
  };

  // ─── Submit: custom-template path ─────────────────────────────────
  const onSubmitCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    let firstError: { key: string; message: string } | null = null;
    const recordError = (key: string, message: string) => {
      if (!errors[key]) errors[key] = message;
      if (!firstError) firstError = { key, message };
    };

    if (!selectedEvent) {
      recordError("event", "Pick the event this recap is for.");
    }
    if (!selectedTemplate) {
      recordError("template", "Pick the recap template.");
    }

    const nextFieldValues = { ...fieldValues };
    const templateFields = (selectedTemplate?.customField ?? []).filter(
      (f): f is NonNullable<typeof f> => Boolean(f),
    );
    const signoffForm = templateFields.some((f) => fieldKind(f) === "signature");

    if (selectedTemplate) {
      for (const f of templateFields) {
        if (fieldKind(f) === "image") continue;
        const id = String(f.id);
        if (isSpendAmountField({ name: f.name, type: f.customFieldType?.name })) {
          const raw = nextFieldValues[id] ?? "";
          const spendErr = spendAmountError(raw);
          if (spendErr) {
            recordError(id, `${f.name}: ${spendErr}`);
            continue;
          }
          const stored = spendAmountStored(raw);
          if (stored != null) nextFieldValues[id] = stored;
        }
        if (signoffForm && (f.name ?? "").trim().toLowerCase() === "first name") {
          const err = clerkFirstNameError(
            nextFieldValues[id] ?? "",
            Boolean(f.required),
          );
          if (err) {
            recordError(id, err);
            continue;
          }
          nextFieldValues[id] = clerkFirstNameValue(nextFieldValues[id] ?? "");
        }
        if (fieldKind(f) === "letter") {
          nextFieldValues[id] = letterValue(nextFieldValues[id] ?? "");
          if (f.required && !nextFieldValues[id]) {
            recordError(id, "Last initial is one letter.");
            continue;
          }
        }
        if (
          fieldKind(f) === "signature" &&
          (f.required || (nextFieldValues[id] ?? "").trim())
        ) {
          const err = signatureError(
            nextFieldValues[id] ?? "",
            Boolean(f.required),
          );
          if (err) {
            recordError(id, err);
            continue;
          }
        }
      }

      // Validate all required fields against normalized `nextFieldValues`
      // (never raw `fieldValues`), so cleaned/normalized spend, clerk name,
      // and letter fields are checked consistently.
      for (const f of templateFields) {
        if (!f.required || fieldKind(f) === "image") continue;
        const id = String(f.id);
        if (errors[id]) continue;
        const normalized = (nextFieldValues[id] ?? "").trim();
        if (isDropOffLocationsField(f)) {
          const dropErr = validateDropOffLocationsValue(normalized);
          if (dropErr) {
            recordError(id, dropErr);
          }
          continue;
        }
        if (isCustomFieldEmpty(f, normalized)) {
          recordError(id, `Please fill in "${f.name}".`);
        }
      }
    }

    if (firstError) {
      const first: { key: string; message: string } = firstError;
      setFieldErrors(errors);
      showAlert(first.message, "warning");
      scrollToInvalidField(first.key);
      return;
    }

    setFieldErrors({});
    if (!selectedEvent || !selectedTemplate) return;
    if (!(await ensureNoMultipleReceiptBlock())) return;

    // One CustomFieldValue per non-empty field. We deliberately don't
    // send blank fields — the detail view renders every template field
    // anyway (it iterates the template, not just stored values), so an
    // unfilled field shows "—" without us persisting an empty row.
    const customFieldValues = templateFields
      // Image fields are captured via the uploader → files[], not as a
      // text value, so skip them here.
      .filter((f) => fieldKind(f) !== "image")
      .map((f) => ({
        customFieldId: String(f.id),
        value: (nextFieldValues[String(f.id)] ?? "").trim(),
      }))
      .filter((v) => v.value !== "");

    // One ProductSampleInput per SKU that actually got handed out. Only
    // gated on when this template tracks samples; rows are coerced to a
    // positive int and blanks / zeros / NaN are dropped so we never
    // persist a "0 units" sample. No-op (undefined) when the template
    // doesn't track samples, so the backend leaves samples untouched.
    const hasPills = templateFields.some((f) =>
      isProductsSampledMultiselect({
        name: f.name,
        type: f.customFieldType?.name ?? "",
      }),
    );
    const hasDropOffs = templateFields.some((f) => isDropOffLocationsField(f));
    const fromDropOffs = (() => {
      if (!hasDropOffs) return [] as { productId: string; quantity: number }[];
      const totals = new Map<string, number>();
      for (const f of templateFields) {
        if (!isDropOffLocationsField(f)) continue;
        const locs = parseDropOffLocations(nextFieldValues[String(f.id)] ?? "");
        for (const row of productSamplesFromDropOffs(locs)) {
          totals.set(
            row.productId,
            (totals.get(row.productId) ?? 0) + row.quantity,
          );
        }
      }
      return [...totals.entries()].map(([productId, quantity]) => ({
        productId,
        quantity,
      }));
    })();
    const productSamples =
      fromDropOffs.length > 0
        ? fromDropOffs
        : selectedTemplate.productSamples || hasPills
          ? Object.entries(sampleQtys)
              .map(([productId, raw]) => ({
                productId,
                quantity: parseLocaleNumber(raw),
              }))
              .filter(
                (s): s is { productId: string; quantity: number } =>
                  s.quantity != null &&
                  Number.isFinite(s.quantity) &&
                  s.quantity > 0,
              )
              .map((s) => ({
                productId: s.productId,
                quantity: Math.round(s.quantity),
              }))
          : [];

    const files = pendingFiles.map(({ blob, categoryName }) => ({
      file: blob,
      fileTypeId: "1",
      fileRecapCategoryId: categoryName,
    }));

    commitCustom({
      variables: {
        input: {
          eventId: selectedEvent.id,
          customRecapTemplateId: selectedTemplate.id,
          name: `${selectedEvent.request?.retailer?.name ?? selectedEvent.name} recap`,
          ambassadorId:
            isAdmin && fillingForOther ? ambassadorOverride || null : null,
          // Write-in name when no real BA was picked. The backend ignores
          // it if ambassadorId is also set (ambassador wins).
          externalBaName:
            isAdmin && fillingForOther && !ambassadorOverride
              ? externalBaName.trim() || null
              : null,
          fillingForAmbassador: isAdmin && fillingForOther,
          // Native CustomRecap fields the custom fill form now captures
          // (previously only collectable post-submit on the detail view).
          // Corporate card is a plain boolean; total engagements is an
          // optional int — send null when left blank rather than 0.
          usedCorpoCard: corpoCardUsed,
          totalEngagements: (() => {
            const fromSamples = engagementsFromSamplesGiven(
              templateFields.map((f) => ({ id: String(f.id), name: f.name })),
              nextFieldValues,
            );
            if (fromSamples != null) return fromSamples;
            const n = num(totalEngagements);
            return n != null && Number.isFinite(n) ? Math.round(n) : null;
          })(),
          customFieldValues,
          // Send the per-SKU samples only when there's at least one — keep
          // the payload identical to before for templates that don't track
          // samples (or when nothing was entered).
          ...(productSamples.length > 0 ? { productSamples } : {}),
          files,
        },
      },
      onCompleted: (res) => {
        if (
          res.createCustomRecap?.success &&
          res.createCustomRecap.customRecap?.uuid
        ) {
          clearDraftOnSubmitSuccess();
          showAlert("Recap submitted.", "success");
          navigate(
            `/recap/view-custom/${res.createCustomRecap.customRecap.uuid}`,
          );
        } else {
          showAlert(
            res.createCustomRecap?.message ?? "Recap submission failed.",
            "error",
          );
        }
      },
      onError: (err) => showAlert(`Recap failed: ${err.message}`, "error"),
    });
  };

  // ─── Submit: legacy fixed-form path ───────────────────────────────
  const onSubmitLegacy = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    let firstError: { key: string; message: string } | null = null;
    const recordError = (key: string, message: string) => {
      if (!errors[key]) errors[key] = message;
      if (!firstError) firstError = { key, message };
    };
    if (!selectedEvent) {
      recordError("event", "Pick the event this recap is for.");
    }
    const spendErr = spendAmountError(accountSpend);
    if (spendErr) {
      recordError("accountSpend", `Account Spend: ${spendErr}`);
    }
    if (firstError) {
      const first: { key: string; message: string } = firstError;
      setFieldErrors(errors);
      showAlert(first.message, "warning");
      scrollToInvalidField(first.key);
      return;
    }
    setFieldErrors({});
    if (!selectedEvent) return;
    if (!(await ensureNoMultipleReceiptBlock())) return;
    const storedSpend = spendAmountStored(accountSpend);
    const files = pendingFiles.map(({ blob, categoryName }) => ({
      file: blob,
      fileTypeId: "1",
      fileRecapCategoryId: categoryName,
    }));
    // Per-SKU samples (product + units), same shape as the custom flow.
    // Sent only when at least one product got a positive quantity.
    const productSamples = Object.entries(sampleQtys)
      .map(([productId, raw]) => ({ productId, quantity: parseLocaleNumber(raw) }))
      .filter(
        (s): s is { productId: string; quantity: number } =>
          s.quantity != null && Number.isFinite(s.quantity) && s.quantity > 0,
      )
      .map((s) => ({ productId: s.productId, quantity: Math.round(s.quantity) }));
    commit({
      variables: {
        input: {
          eventId: selectedEvent.id,
          name: `${selectedEvent.request?.retailer?.name ?? selectedEvent.name} recap`,
          ambassadorId: isAdmin && fillingForOther ? ambassadorOverride || null : null,
          externalBaName:
            isAdmin && fillingForOther && !ambassadorOverride
              ? externalBaName.trim() || null
              : null,
          fillingForAmbassador: isAdmin && fillingForOther,
          totalCansSold: num(totalCansSold),
          totalPacksSold: num(totalPacksSold),
          productsSold: num(productsSold),
          accountSpendAmount: storedSpend == null ? null : Number(storedSpend),
          trafficDescription: trafficDescription || null,
          competitivePresence: competitivePresence || null,
          consumerEngagements: {
            totalConsumer: num(totalConsumer),
            firstTimeConsumers: num(firstTime),
            brandAwareConsumers: num(brandAware),
            willingToPurchaseConsumers: num(willing),
            notWillingConsumers: num(notWilling),
          },
          consumerFeedback: {
            quotes,
            feedback,
            demographics,
            positiveStories,
            reasonsToDecline,
          },
          accountFeedback: {
            doDifferentlyFeedback: doDifferently,
            feedback: accountNotes,
            wasCorpoCardUsed: corpoCardUsed,
          },
          files,
          ...(productSamples.length > 0 ? { productSamples } : {}),
        },
      },
      onCompleted: (res) => {
        if (res.createRecap?.success && res.createRecap.recap?.uuid) {
          clearDraftOnSubmitSuccess();
          showAlert("Recap submitted.", "success");
          navigate(`/recap/view/${res.createRecap.recap.uuid}`);
        } else {
          showAlert(res.createRecap?.message ?? "Recap submission failed.", "error");
        }
      },
      onError: (err) => showAlert(`Recap failed: ${err.message}`, "error"),
    });
  };

  // The form renders the custom-template flow whenever the active tenant
  // has at least one template; only template-less tenants get the legacy
  // fixed grid. A tenant with templates that hasn't picked one yet shows
  // the picker and a prompt (no field grid), so we never silently file a
  // generic recap for a custom-template client.
  const useCustomFlow = templates.length > 0;
  const submitting = useCustomFlow ? customInFlight : inFlight;

  // For the uploader we need a stub uuid so it can namespace blob paths
  // by event. Once create returns the real recap uuid we re-key file
  // rows server-side via AddRecapFile.
  const stubUuid = selectedEvent?.uuid ?? "new";
  const draftIndicator = draftSavedAt ? (
    <span
      data-testid="recap-create-draft-indicator"
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium text-spark-meta border border-spark-border bg-spark-surface-2"
    >
      <Check size={12} strokeWidth={2} aria-hidden />
      {draftRestored ? "Draft restored" : "Draft saved"}
    </span>
  ) : null;

  return (
    <form
      onSubmit={useCustomFlow ? onSubmitCustom : onSubmitLegacy}
      className="spark-scale max-w-4xl mx-auto px-1 sm:px-0 pb-24 md:pb-8 space-y-5"
      noValidate
    >
      <SparkPageHeader
        eyebrow="New recap"
        title="Tell us how it went"
        support={
          isAdmin
            ? "Filling on behalf of a BA? Toggle that below."
            : "We'll auto-link this recap to your assigned shift."
        }
        action={draftIndicator}
      />

      {/* Event picker */}
      <div data-recap-field="event">
      <Card title="Event">
        {selectedEvent ? (
          <div className="rounded-xl p-4 flex items-center justify-between gap-3 flex-wrap" style={{ background: "var(--spark-surface-2)", border: "1px solid var(--spark-border)" }}>
            <div>
              {selectedEvent.tenant?.name && (
                <span
                  className="chip chip-muted mb-1"
                  style={{ display: "inline-flex" }}
                >
                  {selectedEvent.tenant.name}
                </span>
              )}
              <p className="display font-bold text-lg">
                {selectedEvent.request?.retailer?.name ?? selectedEvent.name}
              </p>
              <p className="text-xs mt-1 text-spark-secondary">
                {fmtEventWhen(selectedEvent.date)} · {selectedEvent.address}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedEvent(null)}
              className="text-xs font-medium px-3 py-1.5 rounded-full text-spark-secondary"
              style={{
                background: "rgba(var(--spark-ink-rgb),0.05)",
                border: "1px solid var(--spark-border)",
              }}
            >
              Change
            </button>
          </div>
        ) : (
          <>
            <input
              value={eventQ}
              onChange={(e) => setEventQ(e.target.value)}
              placeholder="Search events by name, retailer, or address…"
              aria-invalid={Boolean(fieldErrors.event)}
              className={inputCls}
              style={
                fieldErrors.event
                  ? { borderColor: "var(--spark-danger-border)" }
                  : undefined
              }
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3 max-h-96 overflow-y-auto">
              {events.map((evt) => (
                <button
                  type="button"
                  key={evt.uuid}
                  onClick={() => {
                    setSelectedEvent(evt);
                    clearFieldError("event");
                  }}
                  className="text-left rounded-xl p-3"
                  style={{ background: "var(--spark-surface-2)", border: "1px solid var(--spark-border)" }}
                >
                  {/* Client/brand label — so you can always tell which
                      client an event belongs to before filing against it. */}
                  {evt.tenant?.name && (
                    <span
                      className="chip chip-muted mb-1"
                      style={{ display: "inline-flex" }}
                    >
                      {evt.tenant.name}
                    </span>
                  )}
                  <p className="text-sm font-semibold">{evt.request?.retailer?.name ?? evt.name}</p>
                  <p className="text-xs mt-1 text-spark-meta">
                    {fmtEventWhen(evt.date)} · {evt.address?.slice(0, 60)}
                  </p>
                </button>
              ))}
              {events.length === 0 && (
                <p className="text-xs text-spark-meta">
                  No matching events
                </p>
              )}
            </div>
          </>
        )}
        {fieldErrors.event ? (
          <p
            role="alert"
            className="text-xs font-medium text-spark-danger"
            style={{ color: "var(--spark-danger)" }}
          >
            {fieldErrors.event}
          </p>
        ) : null}
      </Card>
      </div>

      {/* Template / client selector — the structure this recap is filed
          against. Mirrors ImportConnecteamPdfModal: defaults to the sole
          tenant template, names the client, lets the admin switch when
          there are several. Only shown when the tenant has templates. */}
      {useCustomFlow && (
        <div data-recap-field="template">
        <Card title="Recap template">
          <Field label="Client recap template" error={fieldErrors.template}>
            <select
              value={templateId ?? ""}
              onChange={(e) => {
                setTemplateId(e.target.value || null);
                clearFieldError("template");
              }}
              aria-invalid={Boolean(fieldErrors.template)}
              className={inputCls}
              style={{
                borderColor: fieldErrors.template
                  ? "var(--spark-danger-border)"
                  : templateId
                    ? "rgba(var(--spark-accent-rgb),0.4)"
                    : "var(--spark-warn-border)",
              }}
            >
              <option value="">— Select recap template —</option>
              {templates.map((t) => (
                <option key={String(t.id)} value={String(t.id)}>
                  {t.tenant?.name ? `${t.tenant.name} · ${t.name}` : t.name}
                </option>
              ))}
            </select>
          </Field>
          {selectedTemplate ? (
            <p className="text-xs mt-1" style={{ color: "rgba(var(--spark-accent-rgb),0.85)" }}>
              Filing against{" "}
              <b>{selectedTemplate.tenant?.name ?? "this client"}</b>’s{" "}
              <b>{selectedTemplate.name}</b> ·{" "}
              {(selectedTemplate.customField ?? []).length} fields.
            </p>
          ) : templates.length > 1 ? (
            <p className="text-xs mt-1" style={{ color: "var(--spark-warn-badge-ink)" }}>
              This client has multiple templates — pick the one for this recap.
            </p>
          ) : null}
        </Card>
        </div>
      )}

      {/* Admin-only: pre-fill the whole legacy form from a Connecteam
          recap PDF. Only meaningful on the legacy fixed grid — custom
          templates use the dedicated Import Connecteam modal (which
          drafts a CustomRecap against the template), so this card is
          hidden in the custom flow to avoid two competing importers. */}
      {isAdmin && !useCustomFlow && (
        <Card title="Import from Connecteam">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <p className="text-sm text-spark-secondary">
              Drop a Connecteam recap PDF to auto-fill the numbers and notes
              below. Review everything before submitting — values you've
              already typed are kept.
            </p>
            <label
              className="shrink-0 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold cursor-pointer"
              style={{
                background: parsing ? "var(--spark-surface-2)" : "var(--spark-lime)",
                color: parsing ? "var(--spark-text-meta)" : "var(--spark-on-accent)",
                border: "1px solid var(--spark-border)",
                opacity: parsing ? 0.7 : 1,
                cursor: parsing ? "wait" : "pointer",
              }}
            >
              {parsing ? "Reading PDF…" : "Import from Connecteam PDF"}
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                disabled={parsing}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onPickConnecteamPdf(f);
                  // Reset so picking the same file again re-triggers onChange.
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        </Card>
      )}

      {/* Admin-only filling-for toggle */}
      {isAdmin && (
        <Card title="Filling for a BA?">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={fillingForOther} onChange={(e) => {
              setFillingForOther(e.target.checked);
              if (!e.target.checked) {
                // Toggling off clears any half-picked selection so the
                // mutation doesn't carry a stale uuid when the admin
                // changes their mind.
                setAmbassadorOverride("");
                setAmbassadorDisplayName("");
                setExternalBaName("");
              }
            }} />
            <span className="text-sm">Yes, I'm submitting this on behalf of an ambassador.</span>
          </label>
          {fillingForOther && (
            <Suspense
              fallback={
                <input
                  disabled
                  placeholder="Loading ambassadors…"
                  className={inputCls}
                />
              }
            >
              <AmbassadorPicker
                tenantId={tenantId || null}
                selectedId={ambassadorOverride}
                selectedName={ambassadorDisplayName}
                externalName={externalBaName}
                onSelect={(id, name) => {
                  setAmbassadorOverride(id);
                  setAmbassadorDisplayName(name);
                  setExternalBaName("");
                }}
                onUseExternal={(name) => {
                  // Write-in: record the typed name, drop any real-BA
                  // selection so only externalBaName is submitted.
                  setExternalBaName(name);
                  setAmbassadorOverride("");
                  setAmbassadorDisplayName("");
                }}
                onClear={() => {
                  setAmbassadorOverride("");
                  setAmbassadorDisplayName("");
                  setExternalBaName("");
                }}
              />
            </Suspense>
          )}
        </Card>
      )}

      {/* ─── Custom-template fields, grouped by section ─── */}
      {useCustomFlow && selectedTemplate && (
        <CustomTemplateFields
          template={selectedTemplate}
          values={fieldValues}
          errors={fieldErrors}
          onChange={setFieldValue}
          tenantId={tenantId || selectedTemplate.tenant?.id || null}
          sampleQtys={sampleQtys}
          onSampleQtyChange={setSampleQty}
        />
      )}
      {useCustomFlow && !selectedTemplate && (
        <Card title="Fields">
          <p className="text-sm text-spark-secondary">
            Pick a recap template above to load this client's fields.
          </p>
        </Card>
      )}

      {/* ─── Per-SKU products sampled (template-gated) ───
          Only shown when the picked template tracks samples
          (CustomRecapTemplate.productSamples — on for Liquid Death &c.).
          Lists the tenant's products and a units-sampled input per SKU;
          the values flow into productSamples on submit. Scope to the
          active dashboard tenant, falling back to the template's own
          tenant so it still works when no dashboard tenant is set. */}
      {useCustomFlow &&
        selectedTemplate?.productSamples &&
        !(selectedTemplate.customField ?? []).some(
          (f) =>
            f &&
            isProductsSampledMultiselect({
              name: f.name,
              type: f.customFieldType?.name ?? "",
            }),
        ) && (
        <Suspense
          fallback={
            <Card title="Products sampled">
              <p className="text-sm text-spark-secondary">
                Loading products…
              </p>
            </Card>
          }
        >
          <ProductSamplesSection
            tenantId={tenantId || selectedTemplate.tenant?.id || null}
            quantities={sampleQtys}
            onChange={setSampleQty}
          />
        </Suspense>
      )}

      {/* ─── Native CustomRecap fields (custom flow) ───
          Total Engagements + Corporate Card Used are typed columns on
          CustomRecap (not template customFields), so they have no entry in
          the template-driven field grid above. The detail view renders both
          (Metrics card), but the fill form had no control for either — so
          they always saved null/false. These inputs close that gap. Total
          Engagements stays MANUAL (no auto-compute). Shown only once a
          template is picked so it sits with the rest of the recap fields. */}
      {useCustomFlow && selectedTemplate && (
        <Card title="Engagement & spend">
          {!hideEngagementsInput ? (
            <Field label="Total engagements">
              <input
                value={totalEngagements}
                onChange={(e) => setTotalEngagements(e.target.value)}
                className={inputCls}
                inputMode="numeric"
                placeholder="0"
              />
            </Field>
          ) : null}
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={corpoCardUsed}
              onChange={(e) => setCorpoCardUsed(e.target.checked)}
            />
            <span className="text-sm">
              Corporate card was used for this event spend.
            </span>
          </label>
        </Card>
      )}

      {/* ─── Legacy fixed grid (template-less tenants only) ─── */}
      {!useCustomFlow && (
        <>
          {/* Per-SKU products sampled — also offered on plain (template-less)
              recaps so any client's products + units can be recorded. Same
              card + payload as the custom flow; flows into productSamples on
              submit. Hidden until a tenant context is known. */}
          {tenantId && (
            <Suspense
              fallback={
                <Card title="Products sampled">
                  <p className="text-sm text-spark-secondary">
                    Loading products…
                  </p>
                </Card>
              }
            >
              <ProductSamplesSection
                tenantId={tenantId}
                quantities={sampleQtys}
                onChange={setSampleQty}
              />
            </Suspense>
          )}
          {/* Numbers */}
          <Card title="Numbers">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <Field label="Samples / total consumer">
                <input value={totalConsumer} onChange={(e) => setTotalConsumer(e.target.value)} className={inputCls} inputMode="numeric" placeholder="0" />
              </Field>
              <Field label="First-time">
                <input value={firstTime} onChange={(e) => setFirstTime(e.target.value)} className={inputCls} inputMode="numeric" placeholder="0" />
              </Field>
              <Field label="Brand-aware">
                <input value={brandAware} onChange={(e) => setBrandAware(e.target.value)} className={inputCls} inputMode="numeric" placeholder="0" />
              </Field>
              <Field label="Willing to buy">
                <input value={willing} onChange={(e) => setWilling(e.target.value)} className={inputCls} inputMode="numeric" placeholder="0" />
              </Field>
              <Field label="Not willing">
                <input value={notWilling} onChange={(e) => setNotWilling(e.target.value)} className={inputCls} inputMode="numeric" placeholder="0" />
              </Field>
              <Field label="Products sold *">
                <input
                  value={productsSold}
                  onChange={(e) => {
                    // User-typed change — stop auto-populating from
                    // Cans + Packs from this point on so we don't clobber
                    // their intentional override.
                    setProductsSold(e.target.value);
                    setProductsSoldManual(true);
                  }}
                  className={inputCls}
                  inputMode="numeric"
                  placeholder="0"
                  title="Auto-fills from Cans + Packs until you edit it"
                />
              </Field>
              <Field label="Cans sold">
                <input
                  value={totalCansSold}
                  onChange={(e) => {
                    const next = e.target.value;
                    setTotalCansSold(next);
                    // Auto-update Products Sold from Cans + Packs unless
                    // the user has manually edited Products Sold.
                    if (!productsSoldManual) {
                      const cans = parseLocaleNumber(next) ?? 0;
                      const packs = parseLocaleNumber(totalPacksSold) ?? 0;
                      const sum = cans + packs;
                      setProductsSold(sum > 0 ? String(sum) : "");
                    }
                  }}
                  className={inputCls}
                  inputMode="numeric"
                  placeholder="0"
                />
              </Field>
              <Field label="Packs sold">
                <input
                  value={totalPacksSold}
                  onChange={(e) => {
                    const next = e.target.value;
                    setTotalPacksSold(next);
                    if (!productsSoldManual) {
                      const cans = parseLocaleNumber(totalCansSold) ?? 0;
                      const packs = parseLocaleNumber(next) ?? 0;
                      const sum = cans + packs;
                      setProductsSold(sum > 0 ? String(sum) : "");
                    }
                  }}
                  className={inputCls}
                  inputMode="numeric"
                  placeholder="0"
                />
              </Field>
              <Field
                label="Account spend ($)"
                fieldKey="accountSpend"
                error={fieldErrors.accountSpend}
              >
                <SpendAmountInput
                  value={accountSpend}
                  onChange={(v) => {
                    setAccountSpend(v);
                    clearFieldError("accountSpend");
                  }}
                  inputClassName={inputCls}
                  ariaLabel="Account Spend"
                />
              </Field>
            </div>
            <p className="text-xs text-spark-meta mt-2">
              * Products sold auto-fills from cans + packs. Type a value to
              override.
            </p>
            <Field label="Traffic description">
              <textarea value={trafficDescription} onChange={(e) => setTrafficDescription(e.target.value)} className={inputCls} rows={2} placeholder="Foot traffic, busy hours, slow patches…" />
            </Field>
            <Field label="Competitive presence">
              <textarea value={competitivePresence} onChange={(e) => setCompetitivePresence(e.target.value)} className={inputCls} rows={2} placeholder="Other brands on display? Demos in the store?" />
            </Field>
          </Card>

          {/* Consumer voice */}
          <Card title="Consumer voice">
            <Field label="Quotes (direct lines from real consumers)">
              <textarea value={quotes} onChange={(e) => setQuotes(e.target.value)} className={inputCls} rows={3} />
            </Field>
            <Field label="General feedback">
              <textarea value={feedback} onChange={(e) => setFeedback(e.target.value)} className={inputCls} rows={3} />
            </Field>
            <Field label="Demographics">
              <textarea value={demographics} onChange={(e) => setDemographics(e.target.value)} className={inputCls} rows={2} placeholder="Age, gender mix, vibe of the crowd." />
            </Field>
            <Field label="Positive stories">
              <textarea value={positiveStories} onChange={(e) => setPositiveStories(e.target.value)} className={inputCls} rows={2} />
            </Field>
            <Field label="Reasons to decline">
              <textarea value={reasonsToDecline} onChange={(e) => setReasonsToDecline(e.target.value)} className={inputCls} rows={2} />
            </Field>
          </Card>

          {/* Account feedback */}
          <Card title="Account feedback">
            <Field label="What would you do differently next time?">
              <textarea value={doDifferently} onChange={(e) => setDoDifferently(e.target.value)} className={inputCls} rows={2} />
            </Field>
            <Field label="Anything else about this account?">
              <textarea value={accountNotes} onChange={(e) => setAccountNotes(e.target.value)} className={inputCls} rows={2} />
            </Field>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={corpoCardUsed} onChange={(e) => setCorpoCardUsed(e.target.checked)} />
              <span className="text-sm">Corporate card was used for this event spend.</span>
            </label>
          </Card>
        </>
      )}

      {/* Photos + receipts. We show a per-file chip list with a Remove
          button so the admin can see exactly which photos are queued
          before submit — earlier UI only showed an "N PHOTOS READY"
          counter which made it impossible to tell whether a multi-file
          pick actually landed or only the last one stuck. */}
      <div ref={filesCardRef}>
      <Card title="Photos & files">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={uploadCategory}
            onChange={(e) => setUploadCategory(e.target.value)}
            title="Section for new uploads"
            className="spark-input text-sm rounded-full px-3 py-2"
          >
            {fileCategoryOptions.map((opt) => (
              <option key={opt.id} value={opt.name}>
                {opt.name}
              </option>
            ))}
          </select>
          <RecapUploader
            recapUuid={stubUuid}
            category={
              isReceiptLikeCategory(uploadCategory) ? "receipt" : "photo"
            }
            label={`Upload · ${uploadCategory}`}
            onUploaded={(blob, kind, file) => {
              const id = `rf-${++fileSeqRef.current}-${blob}`;
              const nextItem: PendingRecapFile = {
                id,
                blob,
                categoryName: uploadCategory,
              };
              pendingFilesRef.current = [...pendingFilesRef.current, nextItem];
              setPendingFiles((p) => [...p, nextItem]);
              if (kind === "receipt" || isReceiptLikeCategory(uploadCategory)) {
                startReceiptRead(id, file, blob);
              }
            }}
          />
        </div>
        {isReceiptLikeCategory(uploadCategory) && (
          <p className="text-xs mt-2 text-spark-meta">
            {RECEIPT_PHOTO_TIP}
          </p>
        )}
        <div className="mt-3">
          <ReceiptAdvisoryBanners
            readingCount={receiptReadingCount}
            advisories={activeReceiptAdvisories}
            onDismiss={dismissReceiptAdvisory}
          />
        </div>
        <p className="text-xs mt-3 text-spark-meta">
          {pendingFiles.length} {pendingFiles.length === 1 ? "file" : "files"} ready
        </p>
        {pendingFiles.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {pendingFiles.map((item) => {
              const isMultiReceipt = hasMultipleReceiptsAdvisory(receiptReads[item.id]);
              return (
              <div
                key={item.id}
                data-photo-blocked={isMultiReceipt ? "multiple_receipts" : undefined}
                className="flex items-center justify-between gap-3 rounded-lg px-3 py-2"
                style={{
                  background: isMultiReceipt
                    ? "var(--spark-danger-bg)"
                    : "var(--spark-surface-2)",
                  border: isMultiReceipt
                    ? "1.5px solid var(--spark-danger-border)"
                    : "1px solid var(--spark-border)",
                }}
              >
                <span
                  className={
                    isMultiReceipt
                      ? "text-xs truncate inline-flex items-center gap-1.5 text-spark-danger"
                      : "text-xs truncate inline-flex items-center gap-1.5 text-spark-secondary"
                  }
                  style={{
                    color: isMultiReceipt
                      ? "var(--spark-danger-ink)"
                      : "var(--spark-text-secondary)",
                  }}
                >
                  {isReceiptLikeCategory(item.categoryName) ? (
                    <Paperclip size={12} strokeWidth={1.75} className="shrink-0" aria-hidden />
                  ) : (
                    <Camera size={12} strokeWidth={1.75} className="shrink-0" aria-hidden />
                  )}
                  <span className="truncate">
                    {item.blob.split("/").pop()}
                    <span
                      className={isMultiReceipt ? "text-spark-danger" : "text-spark-meta"}
                      style={{
                        color: isMultiReceipt
                          ? "var(--spark-danger)"
                          : "var(--spark-text-meta)",
                      }}
                    >
                      {" "}
                      · {item.categoryName}
                    </span>
                  </span>
                  {isMultiReceipt && (
                    <span
                      className="text-xs px-2 py-0.5 rounded-full shrink-0 font-semibold"
                      style={{
                        background: "var(--spark-danger)",
                        color: "#ffffff",
                      }}
                    >
                      2+ receipts
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => removePendingFile(item.id)}
                  className="text-xs font-medium px-2.5 py-1 rounded-full shrink-0"
                  style={{
                    background: isMultiReceipt
                      ? "var(--spark-danger)"
                      : "rgba(var(--spark-ink-rgb),0.05)",
                    border: isMultiReceipt
                      ? "1px solid var(--spark-danger-border)"
                      : "1px solid var(--spark-border)",
                    color: isMultiReceipt ? "#ffffff" : "var(--spark-text-secondary)",
                  }}
                >
                  Remove
                </button>
              </div>
              );
            })}
          </div>
        )}
        {pendingFiles.length > 0 && (
          <p className="text-xs mt-2 text-spark-meta">
            Files upload to GCS as you pick them — they only get attached to the recap when you submit. Tap Upload again to add more into the selected section.
          </p>
        )}
      </Card>
      </div>

      {/* Sticky submit — offset above SparkMobileDock (h-14 z-30) on mobile */}
      <div className="sticky bottom-14 md:bottom-0 z-20 -mx-1 sm:mx-0 px-3 py-3 rounded-xl flex items-center justify-between gap-3 flex-wrap border border-spark-border bg-spark-surface">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs text-spark-meta truncate">
            {selectedEvent
              ? `Event: ${selectedEvent.request?.retailer?.name ?? selectedEvent.name}`
              : "Pick an event to submit"}
          </span>
          {draftSavedAt ? (
            <span className="text-xs text-spark-meta hidden sm:inline">
              · {draftRestored ? "Draft restored" : "Draft saved"}
            </span>
          ) : null}
        </div>
        <button
          type="submit"
          disabled={submitting || checkingReceiptsOnSubmit}
          className="px-5 py-3 rounded-xl text-sm font-semibold"
          style={{
            background: "var(--spark-lime)",
            color: "var(--spark-on-accent)",
            opacity: submitting || checkingReceiptsOnSubmit ? 0.5 : 1,
          }}
        >
          {checkingReceiptsOnSubmit
            ? "Checking receipts…"
            : submitting
              ? "Submitting…"
              : "Submit recap →"}
        </button>
      </div>
    </form>
  );
}

const inputCls =
  "spark-input w-full rounded-xl px-3 py-2.5 text-sm focus:outline-none";

const Field: React.FC<{
  label: string;
  error?: string;
  fieldKey?: string;
  children: React.ReactNode;
}> = ({ label, error, fieldKey, children }) => (
  <label className="block" data-recap-field={fieldKey}>
    <span className="text-xs font-medium text-spark-secondary block mb-1.5">
      {label}
    </span>
    {children}
    {error ? (
      <span
        role="alert"
        className="text-xs font-medium text-spark-danger block mt-1.5"
        style={{ color: "var(--spark-danger)" }}
      >
        {error}
      </span>
    ) : null}
  </label>
);

const Card: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="spark-card p-6 space-y-3">
    <p className="text-xs font-semibold text-spark-secondary">
      {title}
    </p>
    {children}
  </div>
);

// Render a custom template's fields grouped by section, in the section
// order the template's layout JSON declares (falling back to first-seen
// order). Each field renders the input appropriate to its field type:
// number → numeric input, long/paragraph → textarea, image → a note that
// photos go in the uploader below, everything else → single-line text.
// Bound to the parent's `values` map keyed by CustomField id.
const CustomTemplateFields: React.FC<{
  template: TemplateNode;
  values: Record<string, string>;
  errors: Record<string, string>;
  onChange: (id: string, v: string) => void;
  tenantId: string | null;
  sampleQtys: Record<string, string>;
  onSampleQtyChange: (productId: string, v: string) => void;
}> = ({ template, values, errors, onChange, tenantId, sampleQtys, onSampleQtyChange }) => {
  const sections = useMemo(() => {
    const fields = (template.customField ?? []).filter(
      (f): f is NonNullable<typeof f> => Boolean(f),
    );
    // Group by section name.
    const bySection = new Map<string, typeof fields>();
    for (const f of fields) {
      const name = f.recapSection?.name ?? "Details";
      if (!bySection.has(name)) bySection.set(name, []);
      bySection.get(name)!.push(f);
    }
    // Order sections by the template layout hint when present.
    const layout = (template.layout ?? {}) as { sections?: unknown };
    const order: string[] = Array.isArray(layout.sections)
      ? (layout.sections as unknown[]).map((s) => String(s))
      : [];
    const ordered = [...bySection.keys()].sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      if (ia === -1 && ib === -1) return 0;
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
    return ordered.map((name) => ({ name, fields: bySection.get(name)! }));
  }, [template]);

  if (sections.length === 0) {
    return (
      <Card title="Fields">
        <p className="text-sm text-spark-secondary">
          This template has no fields configured.
        </p>
      </Card>
    );
  }

  return (
    <>
      {sections.map((section) => (
        <Card key={section.name} title={section.name}>
          {section.fields.some((f) => fieldKind(f) === "signature") ? (
            <p className="text-sm mb-3" style={{ color: "var(--spark-text)" }}>
              The store clerk types a first name and last initial, then signs.
            </p>
          ) : null}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {section.fields.map((f) => {
              const id = String(f.id);
              const kind = fieldKind(f);
              const label = f.required ? `${f.name} *` : f.name;
              const error = errors[id];
              if (kind === "image") {
                return (
                  <div key={id} className="sm:col-span-2" data-recap-field={id}>
                    <Field label={label} error={error}>
                      <p className="text-xs text-spark-meta">
                        Attach this in “Photos & files” below.
                      </p>
                    </Field>
                  </div>
                );
              }
              if (kind === "longtext") {
                if (isDropOffLocationsField(f)) {
                  return (
                    <div key={id} className="sm:col-span-2" data-recap-field={id}>
                      <Suspense
                        fallback={
                          <Field label={label}>
                            <p className="text-sm text-spark-secondary">
                              Loading products…
                            </p>
                          </Field>
                        }
                      >
                        <DropOffLocationsOpsField
                          label={f.name}
                          required={Boolean(f.required)}
                          value={values[id] ?? ""}
                          onChange={(v) => onChange(id, v)}
                          tenantId={tenantId}
                        />
                      </Suspense>
                      {error ? (
                        <p
                          role="alert"
                          className="text-xs font-medium text-spark-danger mt-1.5"
                          style={{ color: "var(--spark-danger)" }}
                        >
                          {error}
                        </p>
                      ) : null}
                    </div>
                  );
                }
                return (
                  <div key={id} className="sm:col-span-2">
                    <Field label={label} fieldKey={id} error={error}>
                      <textarea
                        value={values[id] ?? ""}
                        onChange={(e) => onChange(id, e.target.value)}
                        aria-invalid={Boolean(error)}
                        className={inputCls}
                        style={
                          error
                            ? { borderColor: "var(--spark-danger-border)" }
                            : undefined
                        }
                        rows={Math.max(
                          3,
                          (
                            (f as { placeholder?: string }).placeholder || ""
                          ).split("\n").length + 1,
                        )}
                        placeholder={
                          (f as { placeholder?: string }).placeholder ||
                          undefined
                        }
                      />
                    </Field>
                  </div>
                );
              }
              if (kind === "select") {
                const opts = (f.options ?? []) as readonly string[];
                return (
                  <Field key={id} label={label} fieldKey={id} error={error}>
                    <select
                      value={values[id] ?? ""}
                      onChange={(e) => onChange(id, e.target.value)}
                      aria-invalid={Boolean(error)}
                      className={inputCls}
                      style={
                        error
                          ? { borderColor: "var(--spark-danger-border)" }
                          : undefined
                      }
                    >
                      <option value="">Select…</option>
                      {opts.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </Field>
                );
              }
              if (kind === "multiselect") {
                const opts = (f.options ?? []) as readonly string[];
                // Multi-select values ride as a JSON array string in values[id].
                let selected: string[] = [];
                try {
                  const parsed = JSON.parse(values[id] ?? "[]");
                  if (Array.isArray(parsed)) selected = parsed.map(String);
                } catch {
                  selected = [];
                }
                const pillsWithQty = isProductsSampledMultiselect({
                  name: f.name,
                  type: f.customFieldType?.name ?? "",
                });
                const toggle = (o: string) => {
                  const next = selected.includes(o)
                    ? selected.filter((x) => x !== o)
                    : [...selected, o];
                  onChange(id, JSON.stringify(next));
                };
                const setSelected = (next: string[]) => {
                  onChange(id, JSON.stringify(next));
                };
                if (pillsWithQty) {
                  return (
                    <div key={id} className="sm:col-span-2" data-recap-field={id}>
                      <Suspense
                        fallback={
                          <Field label={label}>
                            <p className="text-sm text-spark-secondary">
                              Loading products…
                            </p>
                          </Field>
                        }
                      >
                        <ProductsSampledPillsField
                          label={label}
                          error={error}
                          options={opts}
                          selected={selected}
                          onSelectedChange={setSelected}
                          tenantId={tenantId}
                          quantities={sampleQtys}
                          onQtyChange={onSampleQtyChange}
                          qtyContextName={template.name}
                          allowedProductTypes={extractProductsSampledTypes(template.layout)}
                        />
                      </Suspense>
                    </div>
                  );
                }
                return (
                  <div key={id} className="sm:col-span-2">
                    <Field label={label} fieldKey={id} error={error}>
                      <div className="flex flex-wrap gap-2">
                        {opts.map((o) => {
                          const on = selected.includes(o);
                          return (
                            <button
                              type="button"
                              key={o}
                              onClick={() => toggle(o)}
                              className="px-3 py-1.5 rounded-lg text-xs border transition-colors"
                              style={{
                                borderColor: on
                                  ? "var(--spark-lime)"
                                  : "rgba(var(--spark-ink-rgb),0.15)",
                                background: on
                                  ? "var(--spark-lime)"
                                  : "transparent",
                                color: on ? "var(--spark-on-accent)" : "rgba(var(--spark-ink-rgb),0.8)",
                              }}
                            >
                              {o}
                            </button>
                          );
                        })}
                      </div>
                    </Field>
                  </div>
                );
              }
              if (fieldKind(f) === "signature") {
                return (
                  <div key={id} className="sm:col-span-2">
                    <Field label={label} fieldKey={id} error={error}>
                      <Suspense fallback={null}>
                        <SignaturePad
                          value={values[id] ?? ""}
                          onChange={(v) => onChange(id, v)}
                          helperColor="var(--spark-text)"
                        />
                      </Suspense>
                    </Field>
                  </div>
                );
              }
              if (fieldKind(f) === "letter" || isLetterType(f.customFieldType?.name)) {
                return (
                  <Field key={id} label={label} fieldKey={id} error={error}>
                    <input
                      value={values[id] ?? ""}
                      maxLength={1}
                      aria-label={f.name ?? "Last initial"}
                      aria-invalid={Boolean(error)}
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                      onChange={(e) => onChange(id, letterValue(e.target.value))}
                      className={inputCls}
                      style={{
                        maxWidth: 88,
                        textTransform: "uppercase",
                        ...(error ? { borderColor: "var(--spark-danger-border)" } : {}),
                      }}
                    />
                  </Field>
                );
              }
              if (isSpendAmountField({
                name: f.name,
                type: f.customFieldType?.name,
              })) {
                return (
                  <Field key={id} label={label} fieldKey={id} error={error}>
                    <SpendAmountInput
                      value={values[id] ?? ""}
                      onChange={(v) => onChange(id, v)}
                      inputClassName={inputCls}
                      ariaLabel={f.name ?? "Spend amount"}
                    />
                  </Field>
                );
              }
              return (
                <Field key={id} label={label} fieldKey={id} error={error}>
                  <input
                    value={values[id] ?? ""}
                    onChange={(e) => onChange(id, e.target.value)}
                    aria-invalid={Boolean(error)}
                    className={inputCls}
                    style={
                      error
                        ? { borderColor: "var(--spark-danger-border)" }
                        : undefined
                    }
                    inputMode={kind === "number" ? "numeric" : undefined}
                    placeholder={
                      kind === "number"
                        ? "0"
                        : (f as { placeholder?: string }).placeholder ||
                          undefined
                    }
                  />
                </Field>
              );
            })}
          </div>
        </Card>
      ))}
    </>
  );
};

// Products Sampled pills + per-selection can qty. Loads the tenant catalog
// so each selected option maps to a Product id for productSamples submit.
const DropOffLocationsOpsField: React.FC<{
  label: string;
  required?: boolean;
  value: string;
  onChange: (v: string) => void;
  tenantId: string | null;
}> = ({ label, required, value, onChange, tenantId }) => {
  const productNodes = useTenantProducts(tenantId);
  const products = useMemo(
    () =>
      productNodes
        .map((p) => ({
          id: String(p.id),
          name: p.name,
          category: p.productType?.name ?? null,
          imageUrl: p.image ?? null,
        })),
    [productNodes],
  );
  return (
    <Suspense fallback={null}>
      <DropOffLocationsField
        label={label}
        required={required}
        value={value}
        onChange={onChange}
        products={products}
        theme="ops"
        accent="var(--spark-lime)"
      />
    </Suspense>
  );
};

const ProductsSampledPillsField: React.FC<{
  label: string;
  error?: string;
  options: readonly string[];
  selected: string[];
  onSelectedChange: (next: string[]) => void;
  tenantId: string | null;
  quantities: Record<string, string>;
  onQtyChange: (productId: string, v: string) => void;
  qtyContextName?: string | null;
  allowedProductTypes?: readonly string[] | null;
}> = ({
  label,
  error,
  options,
  selected,
  onSelectedChange,
  tenantId,
  quantities,
  onQtyChange,
  qtyContextName,
  allowedProductTypes,
}) => {
  const productNodes = useTenantProducts(tenantId);
  const products = useMemo(
    () =>
      filterProductsByAllowedTypes(
        productNodes.map((p) => ({
          id: String(p.id),
          name: p.name,
          category: p.productType?.name ?? null,
          image: p.image ?? null,
        })),
        allowedProductTypes,
      ),
    [productNodes, allowedProductTypes],
  );

  // Live catalog (scoped by template layout.productsSampledProductTypes when
  // set) wins over frozen CustomField.options so new SKUs appear without a
  // second seed, while any out-of-template selected strings remain visible to
  // deselect cleanly.
  const pillOptions = useMemo(() => {
    const fromCatalog = catalogSampleOptions(products);
    const base = fromCatalog.length > 0 ? fromCatalog : [...options];
    const { unlistedSelected } = splitChoiceOptionsWithUnlisted(base, selected);
    return unlistedSelected.length > 0 ? [...unlistedSelected, ...base] : base;
  }, [products, options, selected]);

  const [skuFilter, setSkuFilter] = useState("");
  const searchable = pillOptions.length > 24;
  const visiblePills = useMemo(() => {
    const q = skuFilter.trim().toLowerCase();
    if (!q) return pillOptions;
    return pillOptions.filter((o) => o.toLowerCase().includes(q));
  }, [pillOptions, skuFilter]);

  const selectedRows = pillOptions
    .filter((option) => sampleOptionSelected(option, selected))
    .map((option) => {
      const product = matchProductForSampleOption(option, products);
      return product ? { option, product } : null;
    })
    .filter(
      (
        row,
      ): row is {
        option: string;
        product: (typeof products)[number];
      } => Boolean(row),
    );

  return (
    <Field label={label} error={error}>
      <p className="text-sm mb-2 text-spark-secondary">
        {productSampleQtyHelper(qtyContextName ?? label)}
        {searchable
          ? ` Search filters the list (${selected.length} selected).`
          : null}
      </p>
      {searchable ? (
        <input
          type="search"
          value={skuFilter}
          onChange={(e) => setSkuFilter(e.target.value)}
          placeholder="Search SKUs or brand line…"
          className="spark-input w-full mb-2 px-3 py-2 rounded-lg text-sm focus:outline-none"
          enterKeyHint="search"
          autoComplete="off"
        />
      ) : null}
      <div className="flex flex-wrap gap-2">
        {visiblePills.map((o) => {
          const on = sampleOptionSelected(o, selected);
          return (
            <button
              type="button"
              key={o}
              onClick={() => {
                const product = matchProductForSampleOption(o, products);
                if (on) {
                  // Deselect this SKU — drop catalog label and any legacy alias.
                  onSelectedChange(
                    selected.filter((s) => !sampleOptionSelected(o, [s])),
                  );
                  if (product) onQtyChange(product.id, "");
                } else {
                  const withoutAlias = selected.filter(
                    (s) => !sampleOptionSelected(o, [s]),
                  );
                  onSelectedChange([...withoutAlias, o]);
                  if (product && quantities[product.id] == null) {
                    onQtyChange(product.id, "");
                  }
                }
              }}
              className="px-3 py-1.5 rounded-lg text-xs border transition-colors"
              style={{
                /* Dark ops: orange selected (spark-lime is off-white after quieter chrome). */
                borderColor: on
                  ? "var(--spark-orange, #ef5a2a)"
                  : "rgba(var(--spark-ink-rgb),0.15)",
                background: on ? "rgba(239, 90, 42, 0.85)" : "transparent",
                color: on ? "#fff" : "rgba(var(--spark-ink-rgb),0.8)",
              }}
            >
              {o}
            </button>
          );
        })}
      </div>
      {searchable && visiblePills.length === 0 ? (
        <p className="text-sm mt-2" style={{ color: "var(--spark-text-meta)" }}>
          No SKUs match “{skuFilter.trim()}”.
        </p>
      ) : null}
      {selectedRows.length > 0 ? (
        <div className="mt-3 space-y-2">
          {selectedRows.map(({ option, product }) => (
            <div
              key={product.id}
              className="rounded-xl p-3 flex items-center gap-3"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div
                className="w-12 h-12 rounded-lg shrink-0 grid place-items-center overflow-hidden"
                style={{ background: "rgba(var(--spark-ink-rgb),0.9)" }}
              >
                {product.image ? (
                  <img
                    src={product.image}
                    alt={product.name}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <span
                    className="text-xs font-medium"
                    style={{ color: "var(--spark-on-accent)" }}
                  >
                    SKU
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate" title={option}>
                  {product.name}
                </p>
              </div>
              <input
                value={quantities[product.id] ?? ""}
                onChange={(e) => onQtyChange(product.id, e.target.value)}
                className="spark-input w-20 rounded-lg px-2.5 py-2 text-sm text-right focus:outline-none shrink-0"
                inputMode="numeric"
                placeholder={productSampleQtyUnit(qtyContextName ?? label)}
                aria-label={`${productSampleQtyUnit(qtyContextName ?? label)} — ${product.name}`}
              />
            </div>
          ))}
        </div>
      ) : null}
    </Field>
  );
};

// Per-SKU "products sampled" capture for the custom create flow. Rendered
// only when the selected template's productSamples flag is on (gated by
// the caller). Loads the tenant's products via the shared ProductsQuery
// (same source the legacy Sampled-Products picker and RecapCustomView's
// Product Samples card use) and shows one numeric units-sampled input per
// SKU. Values are owned by the parent (keyed by product id) so the submit
// handler can build the productSamples payload. On-brand: dark surface
// cards, lime accents, mono labels — mirrors the rest of this form.
const ProductSamplesSection: React.FC<{
  tenantId: string | null;
  quantities: Record<string, string>;
  onChange: (productId: string, v: string) => void;
}> = ({ tenantId, quantities, onChange }) => {
  // Pull the tenant's catalog. Scoped to the tenant via filters; we ask
  // for a generous page so a full SKU list shows without paging (mirrors
  // SparkRequestCreate's products picker). store-or-network keeps it warm
  // across template switches.
  const productNodes = useTenantProducts(tenantId);
  const products = useMemo(
    () =>
      productNodes,
    [productNodes],
  );

  // Running total of units across all SKUs — a quick gut-check for the BA
  // ("did I really hand out 480?") without re-adding it themselves.
  const totalUnits = useMemo(
    () =>
      products.reduce((sum, p) => {
        const n = parseLocaleNumber(quantities[String(p.id)] ?? "");
        return sum + (n != null && Number.isFinite(n) && n > 0 ? Math.round(n) : 0);
      }, 0),
    [products, quantities],
  );

  if (products.length === 0) {
    return (
      <Card title="Products sampled">
        <p className="text-sm text-spark-secondary">
          No products are set up for this client yet — add SKUs in Products
          to track units sampled.
        </p>
      </Card>
    );
  }

  return (
    <Card title="Products sampled">
      <p className="text-sm text-spark-secondary">
        Units sampled per SKU. Leave a product at 0 if none went out.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {products.map((p) => {
          const id = String(p.id);
          return (
            <div
              key={id}
              className="rounded-xl p-3 flex items-center gap-3"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div
                className="w-12 h-12 rounded-lg shrink-0 grid place-items-center overflow-hidden"
                style={{ background: "rgba(var(--spark-ink-rgb),0.9)" }}
              >
                {p.image ? (
                  <img
                    src={p.image}
                    alt={p.name}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <span
                    className="text-xs font-medium"
                    style={{ color: "var(--spark-on-accent)" }}
                  >
                    SKU
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate" title={p.name}>
                  {p.name}
                </p>
                {p.productType?.name && (
                  <p className="text-xs mt-0.5 truncate text-spark-meta">
                    {p.productType.name}
                  </p>
                )}
              </div>
              <input
                value={quantities[id] ?? ""}
                onChange={(e) => onChange(id, e.target.value)}
                className="spark-input w-20 rounded-lg px-2.5 py-2 text-sm text-right focus:outline-none shrink-0"
                inputMode="numeric"
                placeholder="0"
                aria-label={`Units sampled — ${p.name}`}
              />
            </div>
          );
        })}
      </div>
      <p className="text-xs font-medium" style={{ color: "var(--spark-lime)" }}>
        {totalUnits} {totalUnits === 1 ? "unit" : "units"} sampled
      </p>
    </Card>
  );
};
