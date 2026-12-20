import Layout from "@/layout/Layout";
import { DeclineCustomRecapMutation } from "@/api/mutations/RecapOpsQaMutations";
import type { RecapOpsQaMutationsDeclineCustomMutation as DeclineCustomRecapMutationType } from "@api/mutations/__generated__/RecapOpsQaMutationsDeclineCustomMutation.graphql";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import AskAiButton from "@/components/ai/AskAiButton";
import { DownloadRingButton } from "@/motion/FeedbackActionButton";
import {
  buildRecapPhotosZipFilename,
  downloadRecapPhotosZip,
} from "@/recap/recapPhotosZip";
import { buildRepeatDemoHref } from "@/recap/repeatDemoUrl";
import { GetCustomRecapQuery } from "@/api/queries/CustomRecapsQuery";
import type { CustomRecapsQueryDetailsQuery as CustomRecapsQueryDetailsQueryType } from "@/api/queries/__generated__/CustomRecapsQueryDetailsQuery.graphql";
import { FileRecapCategoriesQuery } from "@/api/queries/FileRecapCategoriesQuery";
import type { FileRecapCategoriesQuery as FileRecapCategoriesQueryType } from "@/api/queries/__generated__/FileRecapCategoriesQuery.graphql";
import { useTenantProducts } from "@/hooks/useTenantProducts";
import { UpdateCustomRecapMutation } from "@/api/mutations/UpdateCustomRecapMutation";
import type { UpdateCustomRecapMutation as UpdateCustomRecapMutationType } from "@/api/mutations/__generated__/UpdateCustomRecapMutation.graphql";
import { ApproveCustomRecapMutation } from "@/api/mutations/ApproveCustomRecapMutation";
import type { ApproveCustomRecapMutation as ApproveCustomRecapMutationType } from "@/api/mutations/__generated__/ApproveCustomRecapMutation.graphql";
import { ArchiveCustomRecapMutation } from "@/api/mutations/ArchiveCustomRecapMutation";
import type { ArchiveCustomRecapMutation as ArchiveCustomRecapMutationType } from "@/api/mutations/__generated__/ArchiveCustomRecapMutation.graphql";
import { UnarchiveCustomRecapMutation } from "@/api/mutations/UnarchiveCustomRecapMutation";
import type { UnarchiveCustomRecapMutation as UnarchiveCustomRecapMutationType } from "@/api/mutations/__generated__/UnarchiveCustomRecapMutation.graphql";
import { AddCustomRecapFileMutation } from "@/api/mutations/AddCustomRecapFileMutation";
import type { AddCustomRecapFileMutation as AddCustomRecapFileMutationType } from "@/api/mutations/__generated__/AddCustomRecapFileMutation.graphql";
import { DeleteCustomRecapMutation } from "@/api/mutations/DeleteCustomRecapMutation";
import type { DeleteCustomRecapMutation as DeleteCustomRecapMutationType } from "@/api/mutations/__generated__/DeleteCustomRecapMutation.graphql";
import { DeleteCustomRecapFileMutation } from "@/api/mutations/DeleteCustomRecapFileMutation";
import type { DeleteCustomRecapFileMutation as DeleteCustomRecapFileMutationType } from "@/api/mutations/__generated__/DeleteCustomRecapFileMutation.graphql";
import { RecategorizeCustomRecapFileMutation } from "@/api/mutations/RecategorizeCustomRecapFileMutation";
import type { RecategorizeCustomRecapFileMutation as RecategorizeCustomRecapFileMutationType } from "@/api/mutations/__generated__/RecategorizeCustomRecapFileMutation.graphql";
import { PitchDeckMutationsTogglePinMutation } from "@/api/mutations/PitchDeckMutations";
import type { PitchDeckMutationsTogglePinMutation as TogglePinType } from "@/api/mutations/__generated__/PitchDeckMutationsTogglePinMutation.graphql";
import { CreatePhotoAlbumShareLinkMutation } from "@/api/mutations/DataPortabilityMutations";
import type { DataPortabilityMutationsCreatePhotoAlbumShareLinkMutation as CreateAlbumType } from "@api/mutations/__generated__/DataPortabilityMutationsCreatePhotoAlbumShareLinkMutation.graphql";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { LikeBurst } from "@/motion/LikeBurst";
import { tenantLogoCandidates } from "@/layout/tenantLogo";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { photoAlbumPublicUrl } from "@/utils/publicHosts";
import {
  copyOrDownloadBrandedCard,
  downloadBrandedCard,
  type PhotoCollageAspect,
  type PhotoCollageCardKpi,
  type PhotoCollageCardSpec,
} from "@/shared/copyBrandedCard";
import { GenerateCustomRecapPdfMutation } from "@/api/mutations/GenerateCustomRecapPdfMutation";
import type { GenerateCustomRecapPdfMutation as GenerateCustomRecapPdfMutationType } from "@/api/mutations/__generated__/GenerateCustomRecapPdfMutation.graphql";
import { RecapSourceBadge } from "./RecapSourceBadge";
import { coActivationLabel } from "./coActivationLabel";
import { ThirdPartyRecapBadge } from "./ThirdPartyRecapBadge";
import ErrorBoundary from "@/components/ErrorBoundary";
import { RecapDetailSkeleton } from "@/layout/PageSkeletons";
import {
  buildCustomFieldValuesPayload,
  invalidNumberFieldEdit,
  totalEngagementsToSend,
} from "./customRecapSave";
import { editedNote } from "./recapEditHistory";
import { DropOffLocationsReadout } from "./DropOffLocationsReadout";
import {
  isDropOffLocationsField,
  locationHasPin,
  parseDropOffLocations,
  productSamplesFromDropOffs,
} from "./dropOffLocations";
import {
  extractProductsSampledTypes,
  isProductsSampledMultiselect,
  optionSkuName,
  sampleQtyLabels,
  splitChoiceOptionsWithUnlisted,
} from "./productsSampledQty";
import { SpendAmountInput } from "./SpendAmountInput";
import {
  isSpendAmountField,
  spendAmountStored,
  spendAmountSubmitError,
} from "./spendAmount";
import { useAuthStore } from "@/store/authStore";
import { useAdoptRecordTenant } from "@/hooks/useAdoptRecordTenant";
import { RecapReviewChecksQuery } from "@/api/queries/RecapReviewChecksQuery";
import type { RecapReviewChecksQuery as RecapReviewChecksQueryType } from "@api/queries/__generated__/RecapReviewChecksQuery.graphql";
import { reviewCheckCounts, withoutStaffOnlyChecks } from "./reviewCheckDisplay";
import { recapConversionChip, type RecapKpiRow } from "@/shared/sparkStat";
import { useLazyLoadQuery, useMutation, useRelayEnvironment } from "react-relay/hooks";
import { RecapStoreLink } from "@/components/store/StoreLinks";
import {
  useParams,
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router";
import {
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  Suspense,
} from "react";

const SparkConfirm = lazy(() => import("@/shared/SparkConfirm"));
const SparkOverlay = lazy(() => import("@/shared/SparkOverlay"));
import {
  markRecapsListNeedsRefresh,
  recapsListHrefFromReturn,
  recapsListNavState,
} from "./recapListFilters";
import {
  applyRecapApprovalToStore,
  notifyRecapApprovalChanged,
  subscribeRecapApprovalChanged,
} from "./recapApprovalSync";
import {
  getRecapQueueNeighbors,
  markRecapOpenedInQueue,
  markRecapReviewedInQueue,
  recapQueueWarmTargets,
} from "./recapReviewQueue";
import { prefetchRecapDetails } from "./prefetchRecapDetail";
import { refreshSidebarCounts } from "@/hooks/useSidebarCounts";
import { ActionMorphButton } from "@/motion/ActionMorphButton";
import { StatusMorph } from "@/motion/StatusMorph";
import {
  holdActionSuccess,
  type ActionPhase,
} from "@/motion/opsMotion";
import { formatDate, parseLocaleNumber } from "@/utils";
import { formatInstantDate } from "@/utils/formatInstantDate";
import { recapApprovalMeta } from "@/recap/recapApprovalMeta";
import {
  Calendar,
  CalendarPlus,
  Check,
  CheckSquare,
  ChevronDown,
  Copy,
  Download,
  FolderInput,
  Goal,
  LayoutGrid,
  Link2,
  MapPin,
  MoreHorizontal,
  Package,
  Pin,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Users,
  List,
  Image as ImageIcon,
  FileText,
  Trash2,
  Video,
  X as XIcon,
} from "lucide-react";
import { useAlertStore } from "@/store/alertStore";
import { recapDisplayUrl, recapFileUrl, recapGallerySlot, recapVideoPlayUrl } from "@/utils/recapFileUrl";
import { useRecapPageCrumb } from "@/layout/pageCrumb";
import RecapStickyOpsBar from "@/recap/RecapStickyOpsBar";
import useSparkRole from "@/hooks/useSparkRole";
import { tickedByDefault } from "./retailerSuggestionCopy";
import useBaLabel from "@/hooks/useBaLabel";
import { ClientTenantRecapBrand } from "@/recap/TenantBrandedRecap";
import { RecapDocument } from "@/recap/RecapDocument";
import { clientRecapKpis } from "@/recap/clientRecapKpis";
import { formatClientSafeRecapTitle } from "@/recap/clientRecapTitle";
import {
  RecapChoiceChip,
  RecapFieldBlockLabel,
  RecapFieldRow,
  RecapFieldStack,
  RecapShareFieldSections,
} from "@/recap/RecapFieldRows";
import { isCompactRecapMetricRow } from "@/recap/recapFieldLayout";
import {
  formatRecapFieldLabel,
  formatRecapProductName,
  recapLabelsMatch,
} from "@/recap/recapFieldLabel";
import {
  buildFileRecapCategoryOptions,
  defaultUploadCategoryName,
  isReceiptLikeCategory,
  FALLBACK_FILE_CATEGORY_PHOTOS,
  type FileRecapCategoryOption,
} from "@/recap/fileRecapCategoryOptions";
import {
  RecapDetailBackLink,
  RecapDetailChrome,
  RecapDetailPanel,
  RecapDetailTabs,
  RecapKpiStrip,
  type RecapDetailTab,
} from "@/recap/RecapDetailShell";
import { isRecapBodyTab } from "@/recap/recapDetailTabs";
import { RecapClientSignoffMutation } from "@/api/mutations/RecapClientSignoffMutation";
import type { RecapClientSignoffMutation as RecapClientSignoffMutationType } from "@/api/mutations/__generated__/RecapClientSignoffMutation.graphql";
import { ResolveRecapClientFeedbackMutation } from "@/api/mutations/ResolveRecapClientFeedbackMutation";
import type { ResolveRecapClientFeedbackMutation as ResolveRecapClientFeedbackMutationType } from "@/api/mutations/__generated__/ResolveRecapClientFeedbackMutation.graphql";
import { recapTypeForRow } from "@/lib/activationBucket";
import { isLetterType, isSignatureType, letterValue, signatureSrc } from "./retailerSignoff";

const RecapQualityPanel = lazy(() => import("./RecapQualityPanel"));
const RecapReviewChecks = lazy(() => import("./RecapReviewChecks"));
const RecapPhotoTrust = lazy(() => import("./RecapPhotoTrust"));
const RecapReceiptsPanel = lazy(() => import("./RecapReceiptsPanel"));
const RecapAiQaCard = lazy(() =>
  import("@/recap/RecapAiQaCard").then((m) => ({ default: m.RecapAiQaCard })),
);
const RecapPhotoReusePanel = lazy(() =>
  import("./RecapPhotoReusePanel").then((m) => ({
    default: m.RecapPhotoReusePanel,
  })),
);
const RecapBestPhotosPanel = lazy(() =>
  import("./RecapBestPhotosPanel").then((m) => ({
    default: m.RecapBestPhotosPanel,
  })),
);
const RecapShelfPanel = lazy(() =>
  import("./RecapShelfPanel").then((m) => ({ default: m.RecapShelfPanel })),
);
const RetailerSuggestion = lazy(() =>
  import("./RetailerSuggestion").then((m) => ({
    default: m.RetailerSuggestion,
  })),
);
const ThirdPartyStoreMap = lazy(() =>
  import("./ThirdPartyStoreMap").then((m) => ({
    default: m.ThirdPartyStoreMap,
  })),
);
const AmbassadorPicker = lazy(() =>
  import("./AmbassadorPicker").then((m) => ({ default: m.AmbassadorPicker })),
);
const RecapUploader = lazy(() =>
  import("./RecapUploader").then((m) => ({ default: m.RecapUploader })),
);
const DropOffLocationsField = lazy(() =>
  import("./DropOffLocationsField").then((m) => ({
    default: m.DropOffLocationsField,
  })),
);
const SignaturePad = lazy(() =>
  import("./SignaturePad").then((m) => ({ default: m.SignaturePad })),
);
const RecapVideoPlayer = lazy(() =>
  import("@/shared/RecapVideoPlayer").then((m) => ({
    default: m.RecapVideoPlayer,
  })),
);
const ImagePreviewModal = lazy(() =>
  import("./components/ImagePreviewModal").then((m) => ({
    default: m.ImagePreviewModal,
  })),
);
const ShareRecapModal = lazy(
  () => import("@/recap/components/ShareRecapModal"),
);
const RecapEditHistorySheet = lazy(() => import("./RecapEditHistorySheet"));
const RecapClientSignoff = lazy(() =>
  import("@/recap/RecapClientSignoff").then((m) => ({
    default: m.RecapClientSignoff,
  })),
);
const PushToPlanButton = lazy(() => import("@/field/PushToPlanButton"));

/**
 * Isolated non-blocking loader for tenant FileRecapCategoriesQuery so initial
 * custom recap render never waterfalls behind upload-category metadata.
 */
const RecapReviewFlagCountSync: React.FC<{
  recapId: string;
  isCustom: boolean;
  conversion: RecapKpiRow;
  onCountChange: (count: number) => void;
}> = ({ recapId, isCustom, conversion, onCountChange }) => {
  const data = useLazyLoadQuery<RecapReviewChecksQueryType>(
    RecapReviewChecksQuery,
    { recapId, isCustom },
    { fetchPolicy: "store-or-network" },
  );
  const { isAdmin, canToggleRole } = useSparkRole();
  const isStaff = isAdmin && canToggleRole;
  const flagged = useMemo(() => {
    const checks = withoutStaffOnlyChecks(data?.recapReviewChecks, isStaff);
    const counts = reviewCheckCounts(checks);
    const conv = recapConversionChip(conversion);
    return counts.flagged + (conv.status === "flag" ? 1 : 0);
  }, [data, isStaff, conversion]);
  useEffect(() => {
    onCountChange(flagged);
  }, [flagged, onCountChange]);
  return null;
};

const FileRecapCategoriesLoader: React.FC<{
  tenantId: string;
  onLoaded: (options: FileRecapCategoryOption[]) => void;
}> = ({ tenantId, onLoaded }) => {
  const categoriesData = useLazyLoadQuery<FileRecapCategoriesQueryType>(
    FileRecapCategoriesQuery,
    { filters: { tenantId } },
    { fetchPolicy: "store-and-network" },
  );
  const options = useMemo(
    () =>
      buildFileRecapCategoryOptions(
        categoriesData.fileRecapCategories.edges.map((e) => e?.node),
      ),
    [categoriesData],
  );
  useEffect(() => {
    onLoaded(options);
  }, [options, onLoaded]);
  return null;
};

const RECAP_PINNED_IDS_QUERY = `
  query CustomRecapPinnedPhotoIds {
    photoWall(pinnedOnly: true, first: 200, offset: 0) {
      photos {
        id
      }
    }
  }
`;

/**
 * Normalize a CustomRecapFile Relay global ID (e.g. base64 "CustomRecapFile:42")
 * or colon-prefixed ID to the numeric PK expected by `photoWall`,
 * `togglePhotoWallPin`, and `createPhotoAlbumShareLink`.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function normalizePhotoWallFileId(
  rawId: string | null | undefined,
): string | null {
  const trimmed = (rawId ?? "").trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) return trimmed;
  if (trimmed.includes(":")) {
    const tail = trimmed.slice(trimmed.lastIndexOf(":") + 1);
    if (/^\d+$/.test(tail)) return tail;
  }
  try {
    if (typeof atob === "function") {
      const decoded = atob(trimmed);
      const colonIdx = decoded.lastIndexOf(":");
      if (colonIdx >= 0) {
        const tail = decoded.slice(colonIdx + 1).trim();
        if (/^\d+$/.test(tail)) return tail;
      }
    }
  } catch {
    /* non-base64 id — fall through */
  }
  return trimmed;
}

const HYPHEN_COMPOUNDS = new Set([
  "in-store",
  "on-premise",
  "off-premise",
  "on-site",
  "off-site",
  "pop-up",
  "walk-up",
  "drop-off",
  "sign-off",
  "check-in",
  "check-out",
  "follow-up",
  "set-up",
  "first-time",
  "third-party",
  "co-op",
  "co-activation",
  "non-alcoholic",
  "pre-built",
  "one-off",
  "multi-pack",
  "full-service",
  "self-service",
  "all-natural",
  "mid-week",
  "cross-sell",
  "t-shirt",
]);

function formatTemplatePillName(raw: string): string {
  return raw
    .trim()
    .replace(/(\S)\s*-\s*(\S)/g, (match, a: string, b: string) => {
      if (/\s-|- /.test(match)) return `${a} - ${b}`;
      return match;
    })
    .replace(
      /\b([A-Za-z0-9]+)-([A-Z][A-Za-z]+)\b/g,
      (match, left: string, right: string) => {
        if (HYPHEN_COMPOUNDS.has(`${left}-${right}`.toLowerCase())) return match;
        if (
          /^(?:on|off|in|co|non|pre|re|sub|mid|self|pop|walk|drop|sign|check|follow|set|first|third|multi|full|half|high|low|all|cross|one|two|four|six|eight|twelve|t)$/i.test(
            left,
          )
        ) {
          return match;
        }
        return `${left} - ${right}`;
      },
    );
}

/**
 * Collect ordered, deduplicated photo section/bucket names for staff in-place
 * re-bucketing on custom recaps: template photo buckets + tenant categories +
 * any existing categories already present on the recap's files.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function buildRecategorizeSectionOptions(args: {
  templateLayout?: unknown;
  categoryOptions: ReadonlyArray<FileRecapCategoryOption>;
  existingFileCategoryNames?: ReadonlyArray<string | null | undefined>;
}): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw: unknown) => {
    if (typeof raw !== "string") return;
    const clean = raw.trim();
    if (!clean || clean.toLowerCase() === "uncategorized") return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };

  let layoutObj: unknown = args.templateLayout;
  if (typeof layoutObj === "string") {
    try {
      layoutObj = JSON.parse(layoutObj);
    } catch {
      layoutObj = null;
    }
  }
  if (layoutObj && typeof layoutObj === "object" && !Array.isArray(layoutObj)) {
    const rec = layoutObj as Record<string, unknown>;
    const rawBuckets = rec.photoBuckets ?? rec.photo_buckets;
    if (Array.isArray(rawBuckets)) {
      for (const entry of rawBuckets) {
        if (typeof entry === "string") {
          push(entry);
        } else if (entry && typeof entry === "object") {
          const item = entry as Record<string, unknown>;
          push(item.name ?? item.label);
        }
      }
    }
  }

  for (const opt of args.categoryOptions) {
    push(opt.name);
  }
  for (const existing of args.existingFileCategoryNames ?? []) {
    push(existing);
  }
  return out;
}

/**
 * Build honest KPI pills for a custom recap's 2×2 highlight collage PNG
 * (Retail + On-Premise show conversion; Event / Event Activation omits conversion).
 */
// eslint-disable-next-line react-refresh/only-export-components
export function buildCustomRecapCollageKpis(args: {
  sampled: number | null | undefined;
  sold: number | null | undefined;
  peopleEngaged?: number | null | undefined;
  recapType?: string | null | undefined;
  templateName?: string | null | undefined;
}): PhotoCollageCardKpi[] {
  const kpis: PhotoCollageCardKpi[] = [];
  const sampled =
    typeof args.sampled === "number" && Number.isFinite(args.sampled)
      ? args.sampled
      : null;
  const sold =
    typeof args.sold === "number" && Number.isFinite(args.sold)
      ? args.sold
      : null;
  const engaged =
    typeof args.peopleEngaged === "number" && Number.isFinite(args.peopleEngaged)
      ? args.peopleEngaged
      : null;
  if (sampled != null) {
    kpis.push({ label: "Sampled", value: sampled.toLocaleString() });
  }
  if (sold != null) {
    kpis.push({ label: "Sold", value: sold.toLocaleString() });
  }
  const bucket = recapTypeForRow(args.recapType ?? null, args.templateName ?? null);
  if (sampled != null && sampled > 0 && sold != null && bucket !== "event") {
    kpis.push({
      label: "Conversion",
      value: `${((sold / sampled) * 100).toFixed(1)}%`,
    });
  } else if (kpis.length < 3 && engaged != null && engaged !== sampled) {
    kpis.push({ label: "Engaged", value: engaged.toLocaleString() });
  }
  return kpis;
}

// Custom-field type → control kind. Field-type names are lowercase by
// convention (text / number / image / longtext / select / multiselect);
// match case-insensitively and treat anything unknown as text. Mirrors
// SparkRecapCreate.fieldKind so the view and the create form agree on what
// an "image" / "choice" field is.
function customFieldKind(
  typeName: string | null | undefined,
): "image" | "select" | "multiselect" | "signature" | "letter" | "other" {
  const name = (typeName ?? "").toLowerCase();
  if (name === "signature") return "signature";
  if (name === "letter") return "letter";
  if (name.includes("image") || name.includes("photo") || name.includes("img"))
    return "image";
  if (name === "multiselect" || name.includes("multi")) return "multiselect";
  if (name === "select" || name.includes("dropdown")) return "select";
  return "other";
}

// A multiselect answer is persisted as a JSON array of the chosen option
// strings; a single-select answer is the plain option string. Parse either
// shape into a string[] for rendering (and tolerate a legacy plain string
// landing in a multiselect field).
function customFieldHasDisplayValue(
  field: {
    name?: string | null;
    value?: string | null;
    customFieldType?: { name?: string | null } | null;
  },
): boolean {
  if (isDropOffLocationsField(field)) {
    return parseDropOffLocations(field.value).some(
      (loc) => Boolean((loc.placeName ?? "").trim()) || locationHasPin(loc),
    );
  }
  const kind = customFieldKind(field.customFieldType?.name);
  const value = field.value ?? "";
  if (kind === "signature") return Boolean(signatureSrc(value));
  if (kind === "image") return Boolean(value);
  if (kind === "select" || kind === "multiselect") {
    return parseChoiceList(value).length > 0;
  }
  return Boolean(String(value).trim());
}

function parseChoiceList(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map((v) => String(v));
  } catch {
    // not JSON — fall through and treat as a single plain value
  }
  return [value];
}

const ghostBtn: React.CSSProperties = {
  background: "transparent",
  color: "var(--spark-text)",
  border: "1px solid var(--spark-border)",
};
const limeBtn: React.CSSProperties = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
};
const dangerBtn: React.CSSProperties = {
  background: "transparent",
  color: "var(--spark-orange)",
  border: "1px solid rgba(239,90,42,0.4)",
};
const muted: React.CSSProperties = { color: "var(--recap-muted, #5c6154)" };
const faint: React.CSSProperties = { color: "var(--recap-faint, #7a7f70)" };
const lime: React.CSSProperties = { color: "var(--recap-heading, #3f5c12)" };
const hairline: React.CSSProperties = {
  borderBottom: "1px solid var(--recap-border, var(--spark-border))",
};
const inset: React.CSSProperties = {
  border: "1px solid var(--recap-border, var(--spark-border))",
  background: "rgba(20, 22, 15, 0.03)",
};

const KpiCardContainer = ({
  title,
  icon,
  children,
  className,
}: {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) => (
  <div className={`spark-card p-6 ${className ?? ""}`}>
    <p
      className="text-sm font-semibold mb-4 flex items-center gap-2"
      style={{ color: "var(--recap-heading, #3f5c12)" }}
    >
      {icon}
      {formatRecapFieldLabel(title)}
    </p>
    {children}
  </div>
);

// const Gallery3DCard = ({
//   src,
//   alt,
//   debugName,
//   isLoading,
//   onClick,
// }: {
//   src: string;
//   alt: string;
//   debugName?: string;
//   isLoading?: boolean;
//   onClick?: () => void;
// }) => (
//   <div className="hover-3d cursor-pointer" onClick={onClick}>
//     <figure className="w-full aspect-4/3 overflow-hidden rounded-2xl bg-base-200">
//       {isLoading ? (
//         <div className="flex h-full w-full items-center justify-center bg-base-300/40">
//           <div className="flex flex-col items-center gap-3 text-base-content/60">
//             <span className="loading loading-spinner loading-md" />
//             <span className="text-sm">Loading image...</span>
//           </div>
//         </div>
//       ) : (
//         <img
//           src={src}
//           alt={alt}
//           className="w-full h-full object-contain"
//           onError={(event) => {
//             console.error("Gallery image failed to render", {
//               debugName,
//               src,
//               event,
//             });
//           }}
//         />
//       )}
//     </figure>
//     <div></div>
//     <div></div>
//     <div></div>
//     <div></div>
//     <div></div>
//     <div></div>
//     <div></div>
//     <div></div>
//   </div>
// );


const DropOffLocationsEditBridge = ({
  tenantId,
  value,
  onChange,
  required,
  label,
}: {
  tenantId: string | null;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  label: string;
}) => {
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
    <DropOffLocationsField
      label={label}
      required={required}
      value={value}
      onChange={onChange}
      products={products}
      theme="ops"
      accent="var(--spark-lime)"
    />
  );
};

type RecapReturnLocationState = {
  from?: unknown;
  fromLabel?: unknown;
};

function inferReturnLabelFromPath(path: string): string | null {
  const pathname = path.split(/[?#]/)[0].toLowerCase();
  if (pathname.startsWith("/approvals")) return "Approvals";
  if (pathname.startsWith("/field-marketing") || pathname.startsWith("/plans")) {
    return "Plan";
  }
  if (
    pathname.startsWith("/store") ||
    pathname.startsWith("/stores") ||
    pathname.startsWith("/retailer")
  ) {
    return "Store";
  }
  if (pathname.startsWith("/event")) return "Event";
  if (pathname.startsWith("/request")) return "Request";
  if (pathname.startsWith("/today")) return "Today";
  if (pathname.startsWith("/live-board")) return "Live board";
  if (pathname.startsWith("/recaps")) return "Recaps";
  return null;
}

function resolveInternalReturnPath(
  state: unknown,
): { href: string; label: string | null } | null {
  if (!state || typeof state !== "object") return null;
  const raw = state as RecapReturnLocationState;
  const from = typeof raw.from === "string" ? raw.from.trim() : "";
  if (!from || !from.startsWith("/") || from.startsWith("//")) return null;
  const rawLabel =
    typeof raw.fromLabel === "string"
      ? raw.fromLabel.replace(/^←\s*/, "").trim()
      : "";
  return {
    href: from,
    label: rawLabel || inferReturnLabelFromPath(from),
  };
}

type ExistingSampleRow = {
  readonly id?: string | null;
  readonly quantity?: number | null;
  readonly product?: {
    readonly id?: string | null;
    readonly name?: string | null;
    readonly image?: string | null;
  } | null;
};

type EditableSampleProduct = {
  id: string;
  name: string;
  image: string | null;
  productTypeName: string | null;
  isArchived: boolean;
  isOrphan: boolean;
  isOutsideTemplate: boolean;
};

// Edit-mode editor for "Products Sampled" units on the custom-recap view.
// Loads the recap tenant's product catalog (same ProductsQuery the create
// form's picker + the read-only Product Samples card use) and renders one
// numeric units-sampled input per SKU. The parent owns the quantities map
// (keyed by Product global id) and turns it into the productSamples payload
// on save. Synthesizes orphan/cross-brand rows for any positive-qty productId
// absent from the tenant's catalog so admins can inspect and zero them in one
// click alongside archived or out-of-template SKUs.
const ProductSamplesEditor = ({
  tenantId,
  quantities,
  onChange,
  allowedProductTypes,
  existingSamples,
}: {
  tenantId: string | null;
  quantities: Record<string, string>;
  onChange: (productId: string, v: string) => void;
  allowedProductTypes?: readonly string[] | null;
  existingSamples?: ReadonlyArray<ExistingSampleRow | null | undefined> | null;
}) => {
  const productNodes = useTenantProducts(tenantId, { includeArchived: true });
  const allowedTypeSet = useMemo(() => {
    if (!allowedProductTypes || allowedProductTypes.length === 0) return null;
    const set = new Set(
      allowedProductTypes.map((t) => t.trim().toLowerCase()).filter(Boolean),
    );
    return set.size > 0 ? set : null;
  }, [allowedProductTypes]);

  const hasMatchingAllowedType = useMemo(() => {
    if (!allowedTypeSet) return false;
    return productNodes.some(
      (p) =>
        !p.isArchived &&
        allowedTypeSet.has((p.productType?.name ?? "").trim().toLowerCase()),
    );
  }, [productNodes, allowedTypeSet]);

  const isOutsideTemplate = useCallback(
    (p: (typeof productNodes)[number]) =>
      Boolean(
        allowedTypeSet &&
          hasMatchingAllowedType &&
          !allowedTypeSet.has((p.productType?.name ?? "").trim().toLowerCase()),
      ),
    [allowedTypeSet, hasMatchingAllowedType],
  );

  const existingByProductId = useMemo(() => {
    const map = new Map<string, { name: string; image: string | null }>();
    for (const s of existingSamples ?? []) {
      if (!s?.product?.id) continue;
      map.set(String(s.product.id), {
        name: (s.product.name ?? "").trim() || "Unlisted product",
        image: s.product.image ?? null,
      });
    }
    return map;
  }, [existingSamples]);

  const products = useMemo<EditableSampleProduct[]>(() => {
    const knownIds = new Set<string>();
    const catalogRows: EditableSampleProduct[] = [];
    for (const p of productNodes) {
      const id = String(p.id);
      knownIds.add(id);
      const n = parseLocaleNumber(quantities[id] ?? "");
      const hasPositiveQty = n != null && Number.isFinite(n) && n > 0;
      const outside = isOutsideTemplate(p);
      if (!hasPositiveQty && (p.isArchived || outside)) continue;
      catalogRows.push({
        id,
        name: p.name,
        image: p.image ?? null,
        productTypeName: p.productType?.name ?? null,
        isArchived: Boolean(p.isArchived),
        isOrphan: false,
        isOutsideTemplate: outside,
      });
    }
    const orphanRows: EditableSampleProduct[] = [];
    for (const [pid, raw] of Object.entries(quantities)) {
      if (!pid || knownIds.has(pid)) continue;
      const n = parseLocaleNumber(raw ?? "");
      if (n == null || !Number.isFinite(n) || n <= 0) continue;
      const meta = existingByProductId.get(pid);
      orphanRows.push({
        id: pid,
        name: meta?.name ?? `Product ${pid}`,
        image: meta?.image ?? null,
        productTypeName: null,
        isArchived: false,
        isOrphan: true,
        isOutsideTemplate: true,
      });
    }
    return [...orphanRows, ...catalogRows];
  }, [productNodes, quantities, isOutsideTemplate, existingByProductId]);

  const outOfTemplateIdsWithQty = useMemo(
    () =>
      products
        .filter((p) => {
          if (!p.isOutsideTemplate && !p.isArchived && !p.isOrphan) return false;
          const n = parseLocaleNumber(quantities[p.id] ?? "");
          return n != null && Number.isFinite(n) && n > 0;
        })
        .map((p) => p.id),
    [products, quantities],
  );
  const totalUnits = useMemo(
    () =>
      products.reduce((sum, p) => {
        const n = parseLocaleNumber(quantities[p.id] ?? "");
        return (
          sum + (n != null && Number.isFinite(n) && n > 0 ? Math.round(n) : 0)
        );
      }, 0),
    [products, quantities],
  );

  if (products.length === 0) {
    return (
      <p className="text-sm" style={muted}>
        No products are set up for this client yet. Add SKUs under Products
        to track units sampled.
      </p>
    );
  }

  return (
    <>
      {outOfTemplateIdsWithQty.length > 0 && (
        <div
          className="mb-3 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{
            background: "var(--spark-warn-bg, rgba(239, 90, 42, 0.08))",
            border: "1px solid var(--spark-warn-border, rgba(239, 90, 42, 0.28))",
            color: "var(--spark-warn-ink, var(--spark-text))",
          }}
        >
          <span>
            {outOfTemplateIdsWithQty.length} unlisted or archived product sample
            {outOfTemplateIdsWithQty.length === 1 ? "" : "s"} with positive
            quantities
          </span>
          <button
            type="button"
            data-testid="recap-clear-unlisted-samples-btn"
            onClick={() => {
              for (const pid of outOfTemplateIdsWithQty) {
                onChange(pid, "");
              }
            }}
            className="px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer"
            style={dangerBtn}
          >
            Clear unlisted / archived quantities ({outOfTemplateIdsWithQty.length})
          </button>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {products.map((p) => {
          const id = p.id;
          return (
            <div
              key={id}
              className="rounded-xl p-4 flex items-center gap-3"
              style={
                p.isOrphan || p.isArchived
                  ? {
                      ...inset,
                      borderColor:
                        "var(--spark-warn-border, rgba(239, 90, 42, 0.35))",
                    }
                  : inset
              }
            >
              <div className="w-12 h-12 rounded-lg p-1 shrink-0 grid place-items-center overflow-hidden bg-white">
                {p.image ? (
                  <img
                    src={p.image}
                    alt={p.name}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-contain"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                ) : (
                  <span
                    className="text-[11px] font-bold tracking-wider"
                    style={faint}
                  >
                    SKU
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold truncate" title={p.name}>
                  {p.name}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                  {p.isOrphan ? (
                    <span
                      className="mono text-[11px] font-semibold px-1.5 py-0.5 rounded"
                      style={{
                        background:
                          "var(--spark-warn-bg, rgba(239, 90, 42, 0.12))",
                        color:
                          "var(--spark-warn-badge-ink, var(--spark-orange))",
                        border:
                          "1px solid var(--spark-warn-border, rgba(239, 90, 42, 0.35))",
                      }}
                    >
                      Cross-brand / Unlisted
                    </span>
                  ) : null}
                  {p.isArchived ? (
                    <span
                      className="mono text-[11px] font-semibold px-1.5 py-0.5 rounded"
                      style={{
                        background:
                          "var(--spark-warn-bg, rgba(239, 90, 42, 0.10))",
                        color:
                          "var(--spark-warn-badge-ink, var(--spark-orange))",
                        border:
                          "1px solid var(--spark-warn-border, rgba(239, 90, 42, 0.32))",
                      }}
                    >
                      Archived
                    </span>
                  ) : null}
                  {p.productTypeName ? (
                    <p
                      className="text-[11px] uppercase tracking-wider truncate m-0"
                      style={muted}
                    >
                      {p.productTypeName}
                      {!p.isOrphan && p.isOutsideTemplate
                        ? " · not in template"
                        : ""}
                    </p>
                  ) : null}
                </div>
              </div>
              <input
                value={quantities[id] ?? ""}
                onChange={(e) => onChange(id, e.target.value)}
                inputMode="numeric"
                placeholder="0"
                aria-label={`Units sampled for ${p.name}`}
                className="spark-input w-20 text-right shrink-0 text-sm"
              />
            </div>
          );
        })}
      </div>
      <p className="mono text-[11px] mt-3" style={{ ...lime, letterSpacing: "0.14em" }}>
        {totalUnits} UNIT{totalUnits === 1 ? "" : "S"} SAMPLED
      </p>
    </>
  );
};

function RecapVideoThumb({ src }: { src: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <div
        className="flex h-full w-full flex-col items-center justify-center gap-1"
        style={{ color: "var(--spark-lime)" }}
      >
        <Video className="h-8 w-8" />
        <span className="text-[11px] font-black uppercase tracking-wider">
          Video
        </span>
      </div>
    );
  }
  return (
    <video
      src={src}
      muted
      playsInline
      preload="metadata"
      className="pointer-events-none h-full w-full object-cover"
      onError={() => setBroken(true)}
    />
  );
}

const RecapCustomViewInner = ({
  refreshKey,
  onRefresh,
}: {
  refreshKey: number;
  onRefresh: () => void;
}) => {
  const { uuid } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { isAdmin, isClient } = useSparkRole();
  // Brand clients see "First L." — never an ambassador's full name.
  const baLabel = useBaLabel();
  const environment = useRelayEnvironment();
  const [searchParams] = useSearchParams();
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [playingVideo, setPlayingVideo] = useState<{
    playSrc: string;
    fileUrl: string;
    name: string;
  } | null>(null);
  // Id of the Evidences file currently being deleted, so only that card's
  // ×-button shows the in-flight state (the useMutation `isDeletingFile`
  // flag is global to the gallery).
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  // Section a new Evidences upload lands in. Send the category NAME so
  // it never collides with a real FileRecapCategory PK (LD "Table Set
  // Up" is PK 2). "" = Uncategorized.
  const [uploadCategory, setUploadCategory] = useState(
    FALLBACK_FILE_CATEGORY_PHOTOS,
  );

  // A Connecteam import routes here with ?needPhotos=1 when the PDF carried
  // no usable photos — so the admin lands directly in the photo-upload
  // workflow instead of discovering the gap later. We surface a prompt in
  // the Evidences section and scroll it into view. Dismissible per-view.
  const needPhotos = searchParams.get("needPhotos") === "1";

  useEffect(() => {
    if (!isClient) return;
    const root = document.documentElement;
    const prev = root.getAttribute("data-theme");
    root.setAttribute("data-theme", "spark-v2");
    return () => {
      if (prev) root.setAttribute("data-theme", prev);
      else root.removeAttribute("data-theme");
    };
  }, [isClient]);
  const [photoPromptDismissed, setPhotoPromptDismissed] = useState(false);
  const showPhotoPrompt = needPhotos && !photoPromptDismissed;
  const evidenceRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!needPhotos) return;
    // Defer past first paint so the Evidences section is mounted.
    const t = setTimeout(() => {
      evidenceRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 400);
    return () => clearTimeout(t);
  }, [needPhotos]);

  const data = useLazyLoadQuery<CustomRecapsQueryDetailsQueryType>(
    GetCustomRecapQuery,
    { uuid: uuid ?? "" },
    {
      // Paint immediately from warm store while always reconciling fresh
      // approval/sign-off state from the network; bumping refreshKey forces
      // a network-only reload.
      fetchPolicy: refreshKey === 0 ? "store-and-network" : "network-only",
      fetchKey: refreshKey,
    },
  );

  useEffect(
    () =>
      subscribeRecapApprovalChanged(() => onRefresh(), {
        matchUuid: uuid ?? null,
        ignoreSource: "recap-detail",
      }),
    [uuid, onRefresh],
  );

  const recap = data?.customRecap;
  // An emailed "Open recaps" link lands here with whatever client the
  // user last had selected. Move the switcher / topbar / sidebar counts to
  // the recap's own client (only if the user can switch to it).
  useAdoptRecordTenant(
    recap?.event?.tenant ?? recap?.customRecapTemplate?.tenant,
    "recap",
  );
  // Prefer the recap's own tenant over the auth-store dashboard tenant
  // (admins can be switched to another brand while viewing Torch).
  // Loaded in an isolated Suspense boundary below so initial recap paint
  // never blocks on upload category dropdown options.
  const fileCategoryTenantId =
    recap?.customRecapTemplate?.tenant?.id ?? "0";
  const [fileCategoryOptions, setFileCategoryOptions] = useState<
    FileRecapCategoryOption[]
  >(() => buildFileRecapCategoryOptions([]));
  const handleFileCategoriesLoaded = useCallback(
    (nextOptions: FileRecapCategoryOption[]) => {
      setFileCategoryOptions(nextOptions);
    },
    [],
  );
  useEffect(() => {
    setUploadCategory((prev) => {
      if (fileCategoryOptions.some((o) => o.name === prev)) return prev;
      return defaultUploadCategoryName(fileCategoryOptions);
    });
  }, [fileCategoryOptions]);

  const approvalMeta = useMemo(
    () =>
      recap
        ? recapApprovalMeta(
            Boolean(recap.approved),
            recap.approvedBy,
            recap.approvedAt ?? null,
          )
        : null,
    [recap],
  );
  const recapFiles = useMemo(() => recap?.customRecapFiles ?? [], [recap]);

  // ----- Field-level inline edit (admin) -----
  // Lets an admin click "Edit values" to turn every custom-field
  // value into an input, fix one or more, then save. The backend
  // updateCustomRecap mutation replaces the entire customFieldValues
  // set when provided — so we always send the FULL list (changed +
  // unchanged) to keep the others intact. Product samples and sales
  // performance are omitted from the input so the resolver leaves
  // them untouched.
  const showAlert = useAlertStore((s) => s.showAlert);
  const [isEditingValues, setIsEditingValues] = useState(false);
  // Working copy of customField values keyed by customField.id. Seeded
  // from the recap on enter-edit so the user starts with what's
  // already there.
  const [editedValues, setEditedValues] = useState<Record<string, string>>({});
  // Working copy of the recap TITLE — editable inline in edit mode so an
  // admin can rename a recap (e.g. clear the generic "Imported from
  // Connecteam" default) without re-doing it. Seeded from recap.name.
  const [editedName, setEditedName] = useState("");
  // Working copy of per-SKU sampled units, keyed by Product global id.
  // Seeded from the recap's existing CustomRecapProductSample rows on
  // enter-edit; the Product Samples editor writes into it and saveValues
  // turns it into the productSamples payload. This is what lets an admin
  // mark which products were sampled + how many units on a Connecteam-
  // imported recap — imports never create sample rows, so the section was
  // simply absent before.
  const [editedSampleQtys, setEditedSampleQtys] = useState<
    Record<string, string>
  >({});
  // "Corporate Card Used" is a typed boolean on CustomRecap (not a custom
  // field), so it needs its own working-copy state to be editable.
  const [editedUsedCorpoCard, setEditedUsedCorpoCard] = useState(false);
  // "Total Engagements" is a typed int on CustomRecap. It previously had NO
  // editor here, so every edit-values save omitted it and the backend nulled
  // the saved number (that's why a manually-entered total vanished after a
  // later edit/approve). Now editable; raw string for a controlled input,
  // coerced to int on save and ALWAYS sent so an unrelated edit can't drop it.
  const [editedTotalEngagements, setEditedTotalEngagements] = useState("");
  const [engagementsTouched, setEngagementsTouched] = useState(false);
  // Optional note stored on the edit-history rows for this save.
  const [editReason, setEditReason] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyMounted, setHistoryMounted] = useState(false);
  // ----- Ambassador / "filling for BA" inline edit -----
  // Mirrors SparkRecapCreate's filling-for flow. editedAmbassadorId holds
  // the picked/inline-created Ambassador's Relay global id (sent as
  // ambassadorId); editedAmbassadorName is its display label for the
  // picker chip; editedExternalBaName is the free-text write-in;
  // editedFillingForAmbassador is the typed boolean. All seeded from the
  // recap on enter-edit.
  const [editedAmbassadorId, setEditedAmbassadorId] = useState("");
  const [editedAmbassadorName, setEditedAmbassadorName] = useState("");
  const [editedExternalBaName, setEditedExternalBaName] = useState("");
  const [editedFillingForAmbassador, setEditedFillingForAmbassador] =
    useState(false);
  // The recap's own tenant scopes the BA roster picker and product catalog
  // so an admin switched to another brand still edits this brand's SKUs.
  const {
    tenantId: dashboardTenantId,
    tenantMeta: authTenantMeta,
    tenantSlug: authTenantSlug,
  } = useAuthStore();
  const tenantId =
    fileCategoryTenantId !== "0" ? fileCategoryTenantId : dashboardTenantId;
  const [commitUpdateCustomRecap, isSavingValues] =
    useMutation<UpdateCustomRecapMutationType>(UpdateCustomRecapMutation);
  const [commitGeneratePdf, isGeneratingPdf] =
    useMutation<GenerateCustomRecapPdfMutationType>(
      GenerateCustomRecapPdfMutation,
    );
  const [pdfDoneCount, setPdfDoneCount] = useState(0);
  const [commitApprove, isApproving] =
    useMutation<ApproveCustomRecapMutationType>(ApproveCustomRecapMutation);
  const [approvePhase, setApprovePhase] = useState<ActionPhase>("idle");
  const [commitArchive, isArchiving] =
    useMutation<ArchiveCustomRecapMutationType>(ArchiveCustomRecapMutation);
  const [commitUnarchive, isUnarchiving] =
    useMutation<UnarchiveCustomRecapMutationType>(UnarchiveCustomRecapMutation);
  const [commitSignoff, isSigningOff] =
    useMutation<RecapClientSignoffMutationType>(RecapClientSignoffMutation);
  const [commitResolveFeedback, isResolvingFeedback] =
    useMutation<ResolveRecapClientFeedbackMutationType>(
      ResolveRecapClientFeedbackMutation,
    );
  const [commitAddFile] = useMutation<AddCustomRecapFileMutationType>(
    AddCustomRecapFileMutation,
  );
  const [commitDelete, isDeleting] =
    useMutation<DeleteCustomRecapMutationType>(DeleteCustomRecapMutation);
  const [commitDeleteFile, isDeletingFile] =
    useMutation<DeleteCustomRecapFileMutationType>(
      DeleteCustomRecapFileMutation,
    );
  const [commitRecategorizeFile, isRecategorizingFile] =
    useMutation<RecategorizeCustomRecapFileMutationType>(
      RecategorizeCustomRecapFileMutation,
    );
  const [commitPin] = useMutation<TogglePinType>(
    PitchDeckMutationsTogglePinMutation,
  );
  const [commitAlbumShare, sharingAlbum] = useMutation<CreateAlbumType>(
    CreatePhotoAlbumShareLinkMutation,
  );
  const [moveMenuFileId, setMoveMenuFileId] = useState<string | null>(null);
  const [movingFileId, setMovingFileId] = useState<string | null>(null);
  const moveMenuRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(
    Boolean(moveMenuFileId),
    () => setMoveMenuFileId(null),
    moveMenuRef,
    { priority: LAYER_PRIORITY.MENU },
  );
  const [pinnedFileIds, setPinnedFileIds] = useState<Set<string>>(() => new Set());
  const [pinningFileIds, setPinningFileIds] = useState<Set<string>>(() => new Set());
  const [photoSelectMode, setPhotoSelectMode] = useState(false);
  const [selectedPhotoKeys, setSelectedPhotoKeys] = useState<string[]>([]);
  const [collageAspect, setCollageAspect] = useState<PhotoCollageAspect>("landscape");
  const [renderingCollage, setRenderingCollage] = useState(false);
  const [albumComposerOpen, setAlbumComposerOpen] = useState(false);
  const [albumTitle, setAlbumTitle] = useState("");
  const [albumNote, setAlbumNote] = useState("");
  const albumComposerRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(
    albumComposerOpen,
    () => setAlbumComposerOpen(false),
    albumComposerRef,
    { priority: LAYER_PRIORITY.POPOVER },
  );

  const enterEditMode = useCallback(() => {
    const seed: Record<string, string> = {};
    (recap?.customField ?? []).forEach((field) => {
      if (!field) return;
      // customField.id is the template field id (stable). value may
      // be null if the BA didn't fill the field at submit time.
      seed[String(field.id)] = field.value ?? "";
    });
    setEditedValues(seed);
    setEditedName(recap?.name ?? "");
    // Seed sampled-units from existing samples (product global id → qty).
    const sampleSeed: Record<string, string> = {};
    (recap?.customRecapProductSample ?? []).forEach((s) => {
      if (s?.product?.id != null && s?.quantity != null) {
        sampleSeed[String(s.product.id)] = String(s.quantity);
      }
    });
    setEditedSampleQtys(sampleSeed);
    setEditedUsedCorpoCard(!!recap?.usedCorpoCard);
    setEditedTotalEngagements(
      recap?.totalEngagements != null ? String(recap.totalEngagements) : "",
    );
    setEngagementsTouched(false);
    setEditReason("");
    // Seed the ambassador controls from the recap. A linked Ambassador
    // (FK) seeds the picked id + display name; otherwise seed the
    // free-text write-in. fillingForAmbassador is the typed boolean.
    setEditedAmbassadorId(recap?.ambassador?.id ? String(recap.ambassador.id) : "");
    setEditedAmbassadorName(
      [recap?.ambassador?.user?.firstName, recap?.ambassador?.user?.lastName]
        .filter(Boolean)
        .join(" ")
        .trim(),
    );
    setEditedExternalBaName(recap?.externalBaName ?? "");
    setEditedFillingForAmbassador(!!recap?.fillingForAmbassador);
    setIsEditingValues(true);
  }, [
    recap?.customField,
    recap?.name,
    recap?.customRecapProductSample,
    recap?.usedCorpoCard,
    recap?.totalEngagements,
    recap?.ambassador?.id,
    recap?.ambassador?.user?.firstName,
    recap?.ambassador?.user?.lastName,
    recap?.externalBaName,
    recap?.fillingForAmbassador,
  ]);

  const exitEditMode = useCallback(() => {
    setIsEditingValues(false);
    setEditedValues({});
    setEditedName("");
    setEditedSampleQtys({});
    setEditedAmbassadorId("");
    setEditedAmbassadorName("");
    setEditedExternalBaName("");
    setEditedFillingForAmbassador(false);
    setEditReason("");
  }, []);

  // Template fields grouped by section. This is the canonical, COMPLETE
  // field list — the backend's customField resolver returns every field
  // on the template (each enriched with this recap's value, or null when
  // unfilled), so this covers blank fields too. Both the render below and
  // saveValues read from it, so what the admin edits is exactly what gets
  // saved (the dropped-image fix depends on these being the same source).
  const rawCustomFields = recap?.customField;
  const customFieldsBySection = useMemo(() => {
    if (!rawCustomFields) return [];
    type CustomFieldItem = NonNullable<typeof rawCustomFields>[number];
    const sections = new Map<string, CustomFieldItem[]>();

    rawCustomFields.forEach((field) => {
      const sectionName = field.recapSection?.name ?? "Other Details";
      if (!sections.has(sectionName)) {
        sections.set(sectionName, []);
      }
      sections.get(sectionName)!.push(field);
    });

    return Array.from(sections.entries()).map(([name, fields]) => ({
      name,
      fields,
    }));
  }, [rawCustomFields]);

  const saveValues = useCallback((onSaved?: () => void) => {
    if (!recap?.id || isSavingValues) return;
    const eventId = recap.event?.id;
    const templateId = recap.customRecapTemplate?.id;
    if (!eventId || !templateId) {
      showAlert(
        "Can't save: this recap is missing event or template links. Use Move to event first, or ping engineering.",
        "error",
      );
      return;
    }
    // Build the full customFieldValues list from the SAME complete field
    // list the render/edit controls use (every template field, grouped
    // into sections), NOT just the rows that already have a value. This
    // is the fix for the dropped-image bug: a previously-blank field
    // (image / text / number / longtext) is editable in the UI, but if
    // we only walked rows that already existed we'd never include the
    // newly-set value and the backend would drop it. Walking the full
    // template list guarantees a blank-then-filled field is sent.
    //
    // For fields that already have a CustomFieldValue row we pass its
    // customFieldValueId so the backend updates in place; for fields with
    // no row yet we send customFieldValueId: null so the backend upserts
    // (creates) one — update_custom_recap takes the create path when the
    // value id is null and customFieldId is provided. The value is read
    // from the working-copy map (seeded from the recap on enter-edit, so
    // it's always present), falling back to the stored value.
    const allFields = customFieldsBySection.flatMap(
      (section) => section.fields,
    );
    const badNumber = invalidNumberFieldEdit(allFields, editedValues);
    if (badNumber) {
      showAlert(
        `${badNumber.name}: "${badNumber.value}" isn't a number. Enter 0 or more.`,
        "warning",
      );
      return;
    }
    const spendValues = { ...editedValues };
    for (const field of allFields) {
      if (
        !field ||
        !isSpendAmountField({
          name: field.name,
          type: field.customFieldType?.name,
        })
      ) {
        continue;
      }
      const fieldId = String(field.id);
      const raw = spendValues[fieldId] ?? field.value ?? "";
      const spendErr = spendAmountSubmitError(raw, field.value);
      if (spendErr) {
        showAlert(`${field.name}: ${spendErr}`, "warning");
        return;
      }
      const stored = spendAmountStored(raw);
      if (stored != null) spendValues[fieldId] = stored;
    }
    const customFieldValues = buildCustomFieldValuesPayload(
      allFields,
      spendValues,
    );

    // Ambassador to persist: prefer the picked / inline-created BA's id;
    // otherwise fall back to the free-text write-in. UpdateCustomRecapInput
    // accepts both (a resolved ambassador FK wins over a write-in
    // server-side; passing null for both clears the link).
    const ambassadorId = editedAmbassadorId || null;
    const externalBaName = ambassadorId
      ? null
      : editedExternalBaName.trim() || null;

    // Sampled products → one ProductSampleInput per SKU with a positive
    // quantity. Seeded from the recap's current samples on enter-edit so an
    // untouched save round-trips; the resolver replaces the whole set when
    // productSamples is provided (delete-then-recreate). A current sample
    // whose product isn't on the editor's page still survives — its seeded
    // qty stays in editedSampleQtys and is re-sent here.
    const fromDropOffs = (() => {
      const totals = new Map<string, number>();
      for (const field of allFields) {
        if (!isDropOffLocationsField(field)) continue;
        const fieldId = String(field.id);
        const raw = editedValues[fieldId] ?? field.value ?? "";
        for (const row of productSamplesFromDropOffs(
          parseDropOffLocations(raw),
        )) {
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
    const fromEditor = Object.entries(editedSampleQtys)
      .map(([productId, raw]) => {
        const n = parseLocaleNumber(raw ?? "");
        return n != null && Number.isFinite(n) && Math.round(n) > 0
          ? { productId, quantity: Math.round(n) }
          : null;
      })
      .filter(
        (s): s is { productId: string; quantity: number } => s !== null,
      );
    // Drop-off Locations own SKU+cases for Product Seeding; otherwise keep
    // the Product Samples editor map.
    const productSamples =
      fromDropOffs.length > 0 ? fromDropOffs : fromEditor;

    // Never persist a blank title — fall back to the existing name.
    const nextName = editedName.trim() || recap.name || "Recap";

    commitUpdateCustomRecap({
      variables: {
        input: {
          id: recap.id as string,
          name: nextName,
          eventId: eventId as string,
          customRecapTemplateId: templateId as string,
          customFieldValues,
          // Full sampled-products set — the resolver replaces all existing
          // CustomRecapProductSample rows with this list (delete-recreate).
          productSamples,
          // Typed boolean on CustomRecap — now editable from the view.
          usedCorpoCard: editedUsedCorpoCard,
          totalEngagements: totalEngagementsToSend({
            edited: editedTotalEngagements,
            touched: engagementsTouched,
            storedTotal: recap.totalEngagements,
            storedConsumersSampled: recap.consumersSampled,
          }),
          editReason: editReason.trim() || null,
          // Adding/clearing the BA on an existing recap. A resolved
          // ambassador FK wins over any write-in server-side; passing null
          // for both clears the link.
          ambassadorId,
          externalBaName,
          fillingForAmbassador: editedFillingForAmbassador,
        },
      },
      // Insights, the Recaps list strip, Master Tracker etc. read
      // store-or-network; mark everything stale so they refetch the
      // corrected aggregates on next visit instead of painting old totals.
      updater: (store, res) => {
        if (res?.updateCustomRecap?.success) store.invalidateStore();
      },
      onCompleted: (res) => {
        const payload = res.updateCustomRecap;
        if (payload?.success) {
          exitEditMode();
          if (typeof onSaved === "function") {
            onSaved();
          } else {
            showAlert(
              "Recap saved. Insights, Recaps and client views now use these values.",
              "success",
            );
            // Mutation selection updates the store; network-only refetch is
            // the safety net so every editable field (title, Metrics, custom
            // fields, samples, BA) paints from the saved DB row.
            onRefresh();
          }
        } else {
          showAlert(payload?.message ?? "Save failed.", "error");
        }
      },
      onError: (err) =>
        showAlert(`Save failed: ${err.message}`, "error"),
    });
  }, [
    recap?.id,
    recap?.name,
    recap?.event?.id,
    recap?.customRecapTemplate?.id,
    recap?.totalEngagements,
    recap?.consumersSampled,
    customFieldsBySection,
    editedValues,
    editedName,
    editedSampleQtys,
    editedUsedCorpoCard,
    editedTotalEngagements,
    engagementsTouched,
    editReason,
    editedAmbassadorId,
    editedExternalBaName,
    editedFillingForAmbassador,
    isSavingValues,
    commitUpdateCustomRecap,
    showAlert,
    exitEditMode,
    onRefresh,
  ]);

  // Generate (or regenerate) the recap PDF, then open the returned file in
  // a new tab. Mirrors the legacy SparkRecapView PDF button. CustomRecapFile
  // exposes url / displayUrl (no `file` field), so we open url ?? displayUrl.
  const existingPdf = useMemo(() => {
    return (recap?.customRecapFiles ?? []).find((f) => {
      const name = (f?.name ?? "").toLowerCase();
      const typeName = (f?.fileType?.name ?? "").toLowerCase();
      const url = (f?.url || f?.displayUrl || "").toLowerCase();
      if (name.includes("connecteam source")) return false;
      return (
        typeName === "pdf" ||
        name.endsWith(".pdf") ||
        name.includes(" recap.pdf") ||
        url.split("?")[0]?.endsWith(".pdf")
      );
    });
  }, [recap?.customRecapFiles]);
  const existingPdfUrl =
    existingPdf?.url || existingPdf?.displayUrl || "";

  // Always generate-on-demand. Backend reuses a Spark PDF only when the
  // GCS blob still exists and matches the approval badge; otherwise it
  // rebuilds. Opening a cached displayUrl alone used to NoSuchKey when
  // the object had been deleted after the DB row was written.
  const handleGeneratePdf = useCallback(() => {
    if (!recap?.id) return;
    commitGeneratePdf({
      variables: { input: { id: recap.id as string } },
      onCompleted: (res) => {
        const payload = res.generateCustomRecapPdf;
        if (payload?.success) {
          const fileUrl =
            payload.customRecapFile?.url ??
            payload.customRecapFile?.displayUrl ??
            "";
          if (fileUrl) {
            window.open(fileUrl, "_blank", "noopener,noreferrer");
            setPdfDoneCount((c) => c + 1);
            showAlert(
              existingPdfUrl ? "PDF ready." : "PDF generated.",
              "success",
            );
          } else {
            showAlert("PDF generated, but no file URL was returned.", "warning");
          }
        } else {
          showAlert(payload?.message ?? "PDF generation failed.", "error");
        }
      },
      onError: (err) => {
        console.error("Recap PDF failed", err);
        showAlert(
          "We couldn't build the PDF. Please try again in a moment.",
          "error",
        );
      },
    });
  }, [recap?.id, existingPdfUrl, commitGeneratePdf, showAlert]);

  const queueInfo = useMemo(() => getRecapQueueNeighbors(uuid), [uuid]);
  const [queueNavPending, startQueueNav] = useTransition();
  const goToQueueRecap = useCallback(
    (href: string) => {
      startQueueNav(() => {
        navigate(href);
      });
    },
    [navigate],
  );
  useEffect(() => {
    markRecapOpenedInQueue(uuid);
    prefetchRecapDetails(environment, recapQueueWarmTargets(uuid));
  }, [uuid, environment]);

  // Approve the custom recap → backend emails the requestor + mapped RMM
  // (with the PDF). Then return to the list with a forced network refetch
  // so Needs review drops the row (connection cache stays stale otherwise),
  // or advance to the next unapproved recap in the review queue.
  // Spark's suggested store, when the event has none. null = follow the
  // default for this suggestion (ticked unless it is only a guess).
  const retailerProposal = recap?.retailerProposal ?? null;
  const [acceptStoreChoice, setAcceptStoreChoice] = useState<boolean | null>(null);
  const acceptStoreOnApprove = retailerProposal
    ? (acceptStoreChoice ?? tickedByDefault(retailerProposal))
    : false;

  const [commitDeclineCustom, isDecliningCustom] =
    useMutation<DeclineCustomRecapMutationType>(DeclineCustomRecapMutation);
  const [declineModalOpen, setDeclineModalOpen] = useState(false);
  const [declineReasonDraft, setDeclineReasonDraft] = useState("");
  const [declineNotifyBa, setDeclineNotifyBa] = useState(true);
  const [declineRequestRetake, setDeclineRequestRetake] = useState(true);

  const handleDeclineRecap = useCallback(() => {
    if (!recap?.id || isDecliningCustom || !declineReasonDraft.trim()) return;
    commitDeclineCustom({
      variables: {
        input: {
          id: recap.id as string,
          reason: declineReasonDraft.trim(),
          notifyBa: declineNotifyBa,
          requestRetake: declineRequestRetake,
        },
      },
      onCompleted: (res) => {
        const out = res.declineCustomRecap;
        if (out?.success) {
          setDeclineModalOpen(false);
          setDeclineReasonDraft("");
          markRecapsListNeedsRefresh();
          showAlert(out.message || "Recap sent back to ambassador.", "success");
          onRefresh();
        } else {
          showAlert(out?.message || "Could not send recap back.", "error");
        }
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  }, [
    recap?.id,
    isDecliningCustom,
    declineReasonDraft,
    declineNotifyBa,
    declineRequestRetake,
    commitDeclineCustom,
    showAlert,
    onRefresh,
  ]);

  const returnTarget = useMemo(
    () => resolveInternalReturnPath(location.state),
    [location.state],
  );

  const handleApprove = useCallback(
    (advanceToNext = false) => {
      if (!recap?.id || approvePhase !== "idle") return;
      setApprovePhase("pending");
      const nextUnapproved = advanceToNext ? queueInfo?.nextUnapproved : null;
      const nextItemHref = nextUnapproved?.href ?? null;
      if (nextUnapproved) {
        prefetchRecapDetails(environment, [
          {
            uuid: nextUnapproved.uuid,
            isCustom: nextUnapproved.isCustom,
          },
          ...recapQueueWarmTargets(nextUnapproved.uuid),
        ]);
      }
      const recapId = recap.id as string;
      commitApprove({
        variables: {
          input: {
            id: recapId,
            approved: true,
            acceptRetailerProposal: acceptStoreOnApprove || null,
          },
        },
        optimisticUpdater: (store) => {
          applyRecapApprovalToStore(store, [recapId], true);
        },
        updater: (store, res) => {
          if (res?.approveCustomRecap?.success) {
            applyRecapApprovalToStore(
              store,
              [recapId],
              true,
              res.approveCustomRecap.customRecap?.approvedAt ?? null,
            );
          }
        },
        onCompleted: (res) => {
          const payload = res.approveCustomRecap;
          if (payload?.success) {
            markRecapReviewedInQueue(uuid, { approved: true });
            notifyRecapApprovalChanged({
              ids: [recapId],
              uuids: uuid ? [uuid] : [],
              approved: true,
              source: "recap-detail",
            });
            void refreshSidebarCounts(environment, tenantId);
            showAlert(
              "Recap approved. Requestor and mapped RMM emailed.",
              "success",
            );
            setApprovePhase("success");
            void holdActionSuccess(nextItemHref ? 180 : undefined).then(() => {
              markRecapsListNeedsRefresh();
              if (nextItemHref) {
                goToQueueRecap(nextItemHref);
                return;
              }
              navigate(
                returnTarget?.href ??
                  recapsListHrefFromReturn({
                    searchParams,
                    fallbackStatus: "approved",
                  }),
                { state: recapsListNavState(true) },
              );
            });
          } else {
            setApprovePhase("idle");
            showAlert(payload?.message ?? "Approve failed.", "error");
          }
        },
        onError: (err) => {
          setApprovePhase("idle");
          showAlert(`Approve failed: ${err.message}`, "error");
        },
      });
    },
    [
      recap?.id,
      commitApprove,
      showAlert,
      approvePhase,
      acceptStoreOnApprove,
      goToQueueRecap,
      navigate,
      returnTarget?.href,
      searchParams,
      queueInfo?.nextUnapproved,
      uuid,
      environment,
      tenantId,
    ],
  );

  const handleSaveAndApprove = useCallback(() => {
    if (
      !recap ||
      recap.approved ||
      recap.archivedAt ||
      isSavingValues ||
      isApproving ||
      approvePhase !== "idle"
    ) {
      return;
    }
    saveValues(() => {
      handleApprove(Boolean(queueInfo?.nextUnapproved));
    });
  }, [
    recap,
    isSavingValues,
    isApproving,
    approvePhase,
    saveValues,
    handleApprove,
    queueInfo?.nextUnapproved,
  ]);

  useEffect(() => {
    if (!isEditingValues || isClient) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key !== "Enter") return;
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      if (!recap?.approved && !recap?.archivedAt) {
        handleSaveAndApprove();
      } else {
        saveValues();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isEditingValues,
    isClient,
    recap?.approved,
    recap?.archivedAt,
    handleSaveAndApprove,
    saveValues,
  ]);

  const handleArchive = useCallback(() => {
    if (!recap?.id || isArchiving || isUnarchiving) return;
    commitArchive({
      variables: { input: { id: recap.id as string, reason: null } },
      onCompleted: (res) => {
        if (res.archiveCustomRecap?.success) {
          markRecapReviewedInQueue(uuid, { archived: true });
          void refreshSidebarCounts(environment, tenantId);
          showAlert(
            "Recap archived. Kept as proof and hidden from client.",
            "success",
          );
          onRefresh();
        } else {
          showAlert(
            res.archiveCustomRecap?.message ?? "Couldn't archive.",
            "warning",
          );
        }
      },
      onError: (err) =>
        showAlert(`Archive failed: ${err.message}`, "error"),
    });
  }, [
    recap?.id,
    commitArchive,
    showAlert,
    onRefresh,
    isArchiving,
    isUnarchiving,
    uuid,
    environment,
    tenantId,
  ]);

  const handleUnarchive = useCallback(() => {
    if (!recap?.id || isArchiving || isUnarchiving) return;
    commitUnarchive({
      variables: { input: { id: recap.id as string } },
      onCompleted: (res) => {
        if (res.unarchiveCustomRecap?.success) {
          markRecapReviewedInQueue(uuid, { archived: false });
          void refreshSidebarCounts(environment, tenantId);
          showAlert("Recap restored to Needs review.", "success");
          onRefresh();
        } else {
          showAlert(
            res.unarchiveCustomRecap?.message ?? "Couldn't unarchive.",
            "warning",
          );
        }
      },
      onError: (err) =>
        showAlert(`Unarchive failed: ${err.message}`, "error"),
    });
  }, [
    recap?.id,
    commitUnarchive,
    showAlert,
    onRefresh,
    isArchiving,
    isUnarchiving,
    uuid,
    environment,
    tenantId,
  ]);

  // Attach an uploaded blob to this custom recap. RecapUploader fires
  // this once per selected file; addCustomRecapFile returns the FULL
  // customRecapFiles list, so Relay merges it into the store by recap id
  // and the Evidence grid re-renders with the new photo immediately — no
  // page reload (mirrors the legacy addRecapFile photo flow).
  const handlePhotoUploaded = useCallback(
    (blobName: string) => {
      if (!recap?.id) return;
      commitAddFile({
        variables: {
          input: {
            customRecapId: recap.id as string,
            file: blobName,
            fileRecapCategoryId: uploadCategory || null,
          },
        },
        onCompleted: (res) => {
          const payload = res.addCustomRecapFile;
          if (!payload?.success) {
            showAlert(payload?.message ?? "Couldn't attach photo.", "error");
          }
        },
        onError: (err) =>
          showAlert(`Couldn't attach photo: ${err.message}`, "error"),
      });
    },
    [recap?.id, commitAddFile, showAlert, uploadCategory],
  );

  // Delete a single file from the Evidences & Attachments gallery (e.g. a
  // misfiled receipt that landed under "Table setup"). Confirms first,
  // then calls deleteCustomRecapFile — which hard-deletes the
  // CustomRecapFile row (leaving the GCS blob) and returns the FULL
  // refreshed customRecapFiles list, so Relay merges it by recap id and
  // the gallery re-renders without the removed file (no reload). Admin-
  // only + tenant-scoped server-side.
  const [confirmDeleteRecap, setConfirmDeleteRecap] = useState(false);
  const [pendingDeleteFile, setPendingDeleteFile] = useState<{
    fileId: string;
    fileName: string | null | undefined;
  } | null>(null);

  const handleDeleteFile = useCallback(
    (fileId: string, fileName: string | null | undefined) => {
      setPendingDeleteFile({ fileId, fileName });
    },
    [],
  );

  const executeDeleteFile = useCallback(() => {
    if (!pendingDeleteFile) return;
    const { fileId } = pendingDeleteFile;
    setPendingDeleteFile(null);
    setDeletingFileId(fileId);
    commitDeleteFile({
      variables: { input: { id: fileId } },
      onCompleted: (res) => {
        setDeletingFileId(null);
        const payload = res.deleteCustomRecapFile;
        if (payload?.success) {
          showAlert("File removed.", "success");
          onRefresh();
        } else {
          showAlert(payload?.message ?? "Couldn't remove file.", "error");
        }
      },
      onError: (err) => {
        setDeletingFileId(null);
        showAlert(`Couldn't remove file: ${err.message}`, "error");
      },
    });
  }, [pendingDeleteFile, commitDeleteFile, showAlert, onRefresh]);

  // Staff in-place re-bucketing: move a photo into another recap section
  // without deleting or re-uploading the GCS blob.
  const handleRecategorizeFile = useCallback(
    (fileId: string, targetName: string) => {
      const cleanedTarget = targetName.trim();
      if (!cleanedTarget || movingFileId === fileId) return;
      setMovingFileId(fileId);
      commitRecategorizeFile({
        variables: {
          input: { id: fileId, categoryName: cleanedTarget },
        },
        onCompleted: (res) => {
          setMovingFileId(null);
          const payload = res.recategorizeCustomRecapFile;
          if (payload?.success) {
            setMoveMenuFileId(null);
            showAlert(`Moved photo to ${cleanedTarget}`, "success");
            onRefresh();
          } else {
            showAlert(payload?.message ?? "Couldn't move photo.", "error");
          }
        },
        onError: (err) => {
          setMovingFileId(null);
          showAlert(`Couldn't move photo: ${err.message}`, "error");
        },
      });
    },
    [commitRecategorizeFile, movingFileId, onRefresh, showAlert],
  );

  useEffect(() => {
    if (!recap?.id) {
      setPinnedFileIds(new Set());
      return;
    }
    let cancelled = false;
    executeAuthenticatedGraphQL<{
      photoWall?: { photos?: ReadonlyArray<{ id: string }> } | null;
    }>(RECAP_PINNED_IDS_QUERY, {}, { operationKind: "query" })
      .then((res) => {
        if (cancelled) return;
        const ids = (res.data?.photoWall?.photos ?? [])
          .map((p) => normalizePhotoWallFileId(p.id))
          .filter((id): id is string => Boolean(id));
        setPinnedFileIds(new Set(ids));
      })
      .catch(() => {
        /* non-blocking: optimistic pin toggle still works */
      });
    return () => {
      cancelled = true;
    };
  }, [recap?.id]);

  const handleTogglePinFile = useCallback(
    (photoWallId: string) => {
      if (pinningFileIds.has(photoWallId)) return;
      const nextPinned = !pinnedFileIds.has(photoWallId);
      setPinnedFileIds((prev) => {
        const next = new Set(prev);
        if (nextPinned) next.add(photoWallId);
        else next.delete(photoWallId);
        return next;
      });
      setPinningFileIds((prev) => {
        const next = new Set(prev);
        next.add(photoWallId);
        return next;
      });
      commitPin({
        variables: { photoId: photoWallId, pinned: nextPinned },
        onCompleted: (res) => {
          setPinningFileIds((prev) => {
            const next = new Set(prev);
            next.delete(photoWallId);
            return next;
          });
          const out = res.togglePhotoWallPin;
          if (!out?.ok) {
            setPinnedFileIds((prev) => {
              const next = new Set(prev);
              if (nextPinned) next.delete(photoWallId);
              else next.add(photoWallId);
              return next;
            });
            showAlert(
              out?.error || "Could not update Buyer Deck pin for this photo.",
              "warning",
            );
            return;
          }
          setPinnedFileIds((prev) => {
            const next = new Set(prev);
            if (out.isPinned) next.add(photoWallId);
            else next.delete(photoWallId);
            return next;
          });
          showAlert(
            out.isPinned
              ? "Pinned for Buyer Pitch Decks."
              : "Removed from pitch-deck pins.",
            "success",
          );
        },
        onError: () => {
          setPinningFileIds((prev) => {
            const next = new Set(prev);
            next.delete(photoWallId);
            return next;
          });
          setPinnedFileIds((prev) => {
            const next = new Set(prev);
            if (nextPinned) next.delete(photoWallId);
            else next.add(photoWallId);
            return next;
          });
          showAlert("Could not update deck pin.", "error");
        },
      });
    },
    [commitPin, pinnedFileIds, pinningFileIds, showAlert],
  );

  const toggleSelectedPhotoKey = useCallback((key: string) => {
    setSelectedPhotoKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }, []);

  const recategorizeSectionOptions = useMemo(
    () =>
      buildRecategorizeSectionOptions({
        templateLayout: recap?.customRecapTemplate?.layout,
        categoryOptions: fileCategoryOptions,
        existingFileCategoryNames: recapFiles.map((f) => f.fileRecapCategory?.name),
      }),
    [recap?.customRecapTemplate?.layout, fileCategoryOptions, recapFiles],
  );

  // Delete this custom recap (admin-only on the backend; tenant-scoped).
  // Confirms via SparkConfirm first, then navigates back to the recaps list —
  // freeing the event for a fresh recap; the recaps list refetches on mount
  // (store-or-network)
  // so the deleted row is gone when we land there.
  const backToListUrl = useMemo(
    () =>
      returnTarget?.href ??
      recapsListHrefFromReturn({
        searchParams,
        // Deep links / Jump-to without fromStatus: land on the tab that
        // matches this recap instead of always Needs review.
        fallbackStatus: recap?.approved ? "approved" : "needs_review",
      }),
    [returnTarget?.href, searchParams, recap?.approved],
  );
  const backLabel = returnTarget ? (returnTarget.label ?? "Back") : "Recaps";

  const handleDelete = useCallback(() => {
    if (!recap?.id) return;
    setConfirmDeleteRecap(true);
  }, [recap?.id]);

  const executeDeleteRecap = useCallback(() => {
    if (!recap?.id) return;
    setConfirmDeleteRecap(false);
    commitDelete({
      variables: { input: { id: recap.id as string } },
      onCompleted: (res) => {
        const payload = res.deleteCustomRecap;
        if (payload?.success) {
          markRecapReviewedInQueue(uuid, { removed: true });
          void refreshSidebarCounts(environment, tenantId);
          showAlert("Recap deleted.", "success");
          navigate(backToListUrl);
        } else {
          showAlert(payload?.message ?? "Delete failed.", "error");
        }
      },
      onError: (err) => showAlert(`Delete failed: ${err.message}`, "error"),
    });
  }, [recap?.id, commitDelete, showAlert, navigate, backToListUrl, uuid, environment, tenantId]);

  const gallerySlot = useCallback(
    (file: (typeof recapFiles)[number]) =>
      recapGallerySlot({
        url: file.url,
        displayUrl: file.displayUrl,
        fileTypeName: file.fileType?.name,
        categoryName: file.fileRecapCategory?.name,
      }),
    [],
  );

  const isPdfFile = useCallback(
    (file: (typeof recapFiles)[number]) => gallerySlot(file) === "pdf",
    [gallerySlot],
  );

  const isVideoFile = useCallback(
    (file: (typeof recapFiles)[number]) => gallerySlot(file) === "video",
    [gallerySlot],
  );

  // Prefer the backend `displayUrl` everywhere: for HEIC uploads it's the
  // server-converted .jpg sibling, so the gallery renders a plain <img>
  // with no in-browser HEIC decode / bucket-CORS dependency. Falls back to
  // `url` for older query results. Videos keep the original path — the
  // thumb endpoint 404s them, and <img> paints the alt text.
  const displaySrc = useCallback(
    (file: (typeof recapFiles)[number]) =>
      recapDisplayUrl(file.displayUrl || file.url || ""),
    [],
  );

  const rawSrc = useCallback(
    (file: (typeof recapFiles)[number]) =>
      recapFileUrl(file.url || file.displayUrl || ""),
    [],
  );

  const videoSrc = useCallback(
    (file: (typeof recapFiles)[number]) =>
      recapFileUrl(file.url || file.displayUrl || ""),
    [],
  );

  const openVideo = useCallback((file: (typeof recapFiles)[number]) => {
    const fileUrl = recapFileUrl(file.url || file.displayUrl || "");
    if (!fileUrl) return;
    setPlayingVideo({
      playSrc: recapVideoPlayUrl(file.url || file.displayUrl || ""),
      fileUrl,
      name: file.name || "Video",
    });
  }, []);

  const isImageFile = useCallback(
    (file: (typeof recapFiles)[number]) => gallerySlot(file) === "image",
    [gallerySlot],
  );

  const visibleRecapFiles = useMemo(
    () =>
      isClient
        ? recapFiles.filter(
            (file) => !isReceiptLikeCategory(file.fileRecapCategory?.name),
          )
        : recapFiles,
    [isClient, recapFiles],
  );

  const categories = useMemo(() => {
    if (visibleRecapFiles.length === 0) return [];
    const categoryMap = new Map<
      string,
      { name: string; files: (typeof visibleRecapFiles)[number][] }
    >();

    visibleRecapFiles.forEach((file) => {
      const categoryName = file.fileRecapCategory?.name ?? "Uncategorized";
      if (!categoryMap.has(categoryName)) {
        categoryMap.set(categoryName, { name: categoryName, files: [] });
      }
      categoryMap.get(categoryName)!.files.push(file);
    });

    return Array.from(categoryMap.values());
  }, [visibleRecapFiles]);

  const categoriesWithImages = useMemo(
    () =>
      categories.map((category) => ({
        ...category,
        imageFiles: category.files.filter(isImageFile),
        pdfFiles: category.files.filter(isPdfFile),
      })),
    [categories, isImageFile, isPdfFile],
  );

  const flatImages = useMemo(
    () => categoriesWithImages.flatMap((category) => category.imageFiles),
    [categoriesWithImages],
  );

  const flatVideos = useMemo(
    () => categories.flatMap((category) => category.files.filter(isVideoFile)),
    [categories, isVideoFile],
  );

  const firstEmptyImageFieldId = useMemo(() => {
    for (const section of customFieldsBySection) {
      for (const field of section.fields) {
        if (customFieldKind(field.customFieldType?.name) !== "image") continue;
        const val = field.value ?? "";
        if (!val) return String(field.id);
      }
    }
    return null;
  }, [customFieldsBySection]);

  // Download every photo in this recap as a ZIP (mirrors the legacy
  // SparkRecapView "Download photos" button). Uses displaySrc so HEIC
  // uploads come down as their server-converted JPG (viewable anywhere),
  // not an unopenable .heic.
  const [isZipping, setIsZipping] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [staffReviewOpen, setStaffReviewOpen] = useState(false);
  const [activeReviewFlagCount, setActiveReviewFlagCount] = useState(0);
  useEffect(() => {
    setActiveReviewFlagCount(0);
  }, [recap?.id]);
  const reviewConversionRow = useMemo<RecapKpiRow>(
    () => ({
      requestType: null,
      recapType: recapTypeForRow(
        recap?.recapType,
        recap?.customRecapTemplate?.name,
      ),
      engagements: recap?.totalEngagements ?? null,
      consumersSampled: recap?.consumersSampled ?? null,
      productsSold: recap?.soldUnits ?? null,
      isDryDemo: recap?.isDryDemo ?? null,
      peopleEngaged: recap?.peopleEngaged ?? null,
    }),
    [
      recap?.recapType,
      recap?.customRecapTemplate?.name,
      recap?.totalEngagements,
      recap?.consumersSampled,
      recap?.soldUnits,
      recap?.isDryDemo,
      recap?.peopleEngaged,
    ],
  );
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const moreActionsRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(moreActionsOpen, () => setMoreActionsOpen(false), moreActionsRef, {
    priority: LAYER_PRIORITY.MENU,
  });
  const [detailTab, setDetailTab] = useState<RecapDetailTab>("overview");
  const clientBrandName = useMemo(
    () => tenantDisplayName(authTenantMeta?.requestUrlName, authTenantSlug) || null,
    [authTenantMeta?.requestUrlName, authTenantSlug],
  );

  const displayRecapName = useMemo(() => {
    if (!recap) return "";
    const raw = recap.name ?? "";
    if (!isClient) return raw;
    return (
      formatClientSafeRecapTitle(raw, {
        brandName: clientBrandName,
        retailerName: recap.eventRetailer ?? recap.retailer?.name ?? null,
        locationLabel: recap.eventVenue ?? recap.location?.name ?? null,
      }) || raw
    );
  }, [isClient, recap, clientBrandName]);

  const handleDownloadPhotos = useCallback(async () => {
    if (flatImages.length === 0) {
      showAlert("No photos to download.", "warning");
      return;
    }
    setIsZipping(true);
    try {
      const zipName = buildRecapPhotosZipFilename({
        brand: useAuthStore.getState().tenantSlug,
        store: recap?.location?.name ?? (displayRecapName || recap?.name),
        date: recap?.event?.date,
        fallback: `recap-${(uuid ?? "").slice(-6) || "photos"}`,
      });
      const added = await downloadRecapPhotosZip(
        flatImages.map((f) => ({ url: displaySrc(f), fallbackUrl: rawSrc(f) })),
        zipName,
      );
      if (added === 0) {
        showAlert("No downloadable photos.", "warning");
        return;
      }
      showAlert(
        `Downloaded ${added} photo${added === 1 ? "" : "s"}.`,
        "success",
      );
    } catch (e) {
      showAlert(`Download failed: ${(e as Error).message}`, "error");
    } finally {
      setIsZipping(false);
    }
  }, [
    flatImages,
    displaySrc,
    rawSrc,
    showAlert,
    uuid,
    recap?.location?.name,
    displayRecapName,
    recap?.name,
    recap?.event?.date,
  ]);

  const closePreview = useCallback(() => {
    setPreviewIndex(null);
  }, []);

  // Keyboard (Esc / ← / → / zoom) lives on PhotoLightbox.

  const currentPreview =
    flatImages && previewIndex !== null ? flatImages[previewIndex] : null;
  const currentPreviewSrc = currentPreview ? displaySrc(currentPreview) : "";

  const qtyLabels = useMemo(
    () => sampleQtyLabels(recap?.customRecapTemplate?.layout),
    [recap?.customRecapTemplate?.layout],
  );
  const allowedSampleProductTypes = useMemo(
    () => extractProductsSampledTypes(recap?.customRecapTemplate?.layout),
    [recap?.customRecapTemplate?.layout],
  );
  const unitsSampled = useMemo(
    () =>
      (recap?.customRecapProductSample ?? []).reduce(
        (sum, s) => sum + (s.quantity ?? 0),
        0,
      ),
    [recap?.customRecapProductSample],
  );
  const reviewKpis = useMemo(
    () =>
      clientRecapKpis({
        engagements: recap?.totalEngagements,
        consumersSampled: recap?.consumersSampled,
        soldUnits: recap?.soldUnits,
        unitsSampled,
        photoCount: flatImages.length,
        activationType: recap?.customRecapTemplate?.name ?? null,
        isDryDemo: recap?.isDryDemo,
        peopleEngaged: recap?.peopleEngaged,
        unitsSampledLabel: qtyLabels.total || undefined,
      }),
    [
      recap?.totalEngagements,
      recap?.consumersSampled,
      recap?.isDryDemo,
      recap?.peopleEngaged,
      recap?.soldUnits,
      unitsSampled,
      flatImages.length,
      recap?.customRecapTemplate?.name,
      qtyLabels.total,
    ],
  );

  const lastEditedNote = useMemo(
    () => editedNote(recap?.metricEdits),
    [recap?.metricEdits],
  );

  const crumbTitle = useMemo(() => {
    if (!recap) return null;
    const venue =
      displayRecapName ||
      recap.eventRetailer ||
      recap.retailer?.name ||
      recap.eventVenue ||
      "Recap";
    const date = formatDate(recap.event?.date ?? recap.eventDate ?? null);
    return date && date !== "—" && date !== "-" ? `${venue} · ${date}` : venue;
  }, [recap, displayRecapName]);
  useRecapPageCrumb(crumbTitle);

  const openShare = useCallback(() => {
    if (!recap?.shareToken) {
      showAlert("Share link isn't ready yet.", "warning");
      return;
    }
    setShareOpen(true);
  }, [recap?.shareToken, showAlert]);

  const repeatHref = useMemo(() => {
    if (!recap) return null;
    const skuNames = (recap.customRecapProductSample ?? [])
      .map((s) => s.product?.name ?? null)
      .filter((name): name is string => Boolean(name));
    return buildRepeatDemoHref({
      isAuthenticated: true,
      storeName:
        recap.eventRetailer ??
        recap.retailer?.name ??
        recap.typedStoreName ??
        recap.eventVenue ??
        recap.location?.name ??
        recap.event?.name ??
        displayRecapName,
      address:
        recap.typedStoreAddress ??
        ([recap.eventVenue, recap.eventCity, recap.eventState ?? recap.state?.name]
          .filter(Boolean)
          .join(", ") ||
          null),
      state: recap.eventState ?? recap.state?.name ?? null,
      skuNames,
      sourceLabel: "recap",
    });
  }, [recap, displayRecapName]);

  const handleCopyRecapBrief = useCallback(async () => {
    if (!recap) return;
    const stats = [
      recap.consumersSampled != null
        ? `Sampled: ${recap.consumersSampled.toLocaleString("en-US")}`
        : null,
      recap.soldUnits != null
        ? `Units sold: ${recap.soldUnits.toLocaleString("en-US")}`
        : null,
      recap.totalEngagements != null && recap.consumersSampled == null
        ? `Engagements: ${recap.totalEngagements.toLocaleString("en-US")}`
        : null,
    ].filter(Boolean);
    const sampledProducts = (recap.customRecapProductSample ?? [])
      .filter((s) => s.product?.name)
      .slice(0, 6)
      .map((s) => `${s.product?.name}${s.quantity != null ? ` (${s.quantity})` : ""}`);
    const lines = [
      displayRecapName || recap.event?.name || "Field Recap",
      [recap.event?.name, recap.event?.date].filter(Boolean).join(" · "),
      stats.length > 0 ? stats.join(" · ") : null,
      sampledProducts.length > 0
        ? `Products: ${sampledProducts.join(", ")}`
        : null,
      flatImages.length > 0 ? `Field photos: ${flatImages.length}` : null,
      typeof window !== "undefined" ? window.location.href : null,
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      showAlert("Recap brief copied.", "success");
    } catch {
      showAlert("Could not copy recap brief.", "error");
    }
  }, [recap, displayRecapName, flatImages.length, showAlert]);

  if (!recap) {
    return (
      <div
        className="spark-card p-8 text-sm"
        style={{ color: "rgba(var(--spark-ink-rgb),0.7)" }}
      >
        Recap not found.
      </div>
    );
  }

  const placeParts: string[] = [];
  for (const part of [
    recap.eventRetailer ?? recap.retailer?.name,
    recap.eventVenue ?? recap.location?.name,
    recap.eventCity,
    recap.eventState ?? recap.state?.name,
  ]) {
    const clean = (part ?? "").trim();
    if (
      clean &&
      !placeParts.some((p) => p.toLowerCase() === clean.toLowerCase())
    ) {
      placeParts.push(clean);
    }
  }
  const place = placeParts.join(" · ");
  const previewStoreLabel = (
    displayRecapName ||
    recap.eventRetailer ||
    recap.retailer?.name ||
    recap.eventVenue ||
    recap.location?.name ||
    ""
  ).trim();
  const rawPreviewDate = formatDate(recap.event?.date ?? recap.eventDate ?? null);
  const previewDateLabel =
    rawPreviewDate && rawPreviewDate !== "—" ? rawPreviewDate : "";

  const videoModal = playingVideo ? (
    <Suspense fallback={null}>
      <RecapVideoPlayer
        src={playingVideo.playSrc}
        fileUrl={playingVideo.fileUrl}
        name={playingVideo.name}
        onClose={() => setPlayingVideo(null)}
      />
    </Suspense>
  ) : null;

  const inner = (
    <>
      {!isClient && fileCategoryTenantId !== "0" ? (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <FileRecapCategoriesLoader
              tenantId={fileCategoryTenantId}
              onLoaded={handleFileCategoriesLoaded}
            />
          </Suspense>
        </ErrorBoundary>
      ) : null}
      <div className="space-y-3 max-w-7xl pb-6 recap-min-type">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <RecapDetailBackLink to={backToListUrl}>
              ← {backLabel}
            </RecapDetailBackLink>
            {/* Edit-values toolbar. Toggles every custom-field value
                in the sections below into an editable input, with
                Save / Cancel pair here at the top. Re-renders the
                view in read mode after a successful save (relay store
                updated from the mutation's selection set). */}
            {!isEditingValues ? (
              <div className="flex items-center gap-2 flex-wrap" data-no-print="">
                {recap.approved ? (
                  <>
                    <span className="chip chip-lime">
                      <StatusMorph value="Approved" />
                    </span>
                    {!isClient && approvalMeta ? (
                      <span
                        className="mono text-[11px]"
                        style={{
                          letterSpacing: "0.1em",
                          color: "rgba(var(--spark-ink-rgb),0.55)",
                        }}
                      >
                        {approvalMeta}
                      </span>
                    ) : null}
                  </>
                ) : (
                  <span className="chip chip-orange">
                    <StatusMorph value="Needs review" />
                  </span>
                )}
                {recap.archivedAt ? (
                  <span className="chip chip-orange">
                    <StatusMorph value="Archived" />
                  </span>
                ) : null}
                {isClient ? (
                  <button
                    type="button"
                    onClick={openShare}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap cursor-pointer"
                    style={ghostBtn}
                  >
                    <Share2 size={14} strokeWidth={1.85} aria-hidden />
                    <span>Share</span>
                  </button>
                ) : repeatHref ? (
                  <Link
                    to={repeatHref}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap"
                    style={{ ...ghostBtn, textDecoration: "none" }}
                    title="Schedule another demo at this store with details and SKUs pre-filled"
                  >
                    <CalendarPlus size={14} strokeWidth={1.85} aria-hidden />
                    <span>Rebook store →</span>
                  </Link>
                ) : null}
                <DownloadRingButton
                  onClick={handleGeneratePdf}
                  busy={isGeneratingPdf}
                  idleLabel={existingPdfUrl ? "Download PDF" : "PDF"}
                  busyLabel="Generating…"
                  doneLabel="PDF ready"
                  successCount={pdfDoneCount}
                  className="px-4 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap cursor-pointer"
                  style={{
                    background: "var(--spark-text)",
                    color: "var(--spark-bg)",
                    border: "1px solid var(--spark-text)",
                    opacity: isGeneratingPdf ? 0.5 : 1,
                  }}
                  title={
                    existingPdfUrl
                      ? "Download the ready PDF (regenerates if missing)"
                      : "Generate and download this recap as a PDF"
                  }
                />
                <div ref={moreActionsRef} className="relative">
                  <button
                    type="button"
                    data-testid="recap-custom-more-actions-btn"
                    aria-label="Export and more recap actions"
                    aria-haspopup="menu"
                    aria-expanded={moreActionsOpen}
                    onClick={() => setMoreActionsOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap cursor-pointer"
                    style={ghostBtn}
                  >
                    <MoreHorizontal size={15} strokeWidth={1.9} aria-hidden />
                    <span>Export &amp; more</span>
                  </button>
                  {moreActionsOpen ? (
                    <div
                      role="menu"
                      aria-label="Recap actions"
                      className="absolute right-0 mt-1.5 w-60 rounded-xl p-1.5 z-30 space-y-0.5"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                        boxShadow: "0 12px 28px rgba(20, 22, 15, 0.16)",
                      }}
                    >
                      {flatImages.length > 0 ? (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMoreActionsOpen(false);
                            void handleDownloadPhotos();
                          }}
                          disabled={isZipping}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-[var(--spark-surface-2)] cursor-pointer disabled:opacity-45"
                          style={{ color: "var(--spark-text)" }}
                          title="Download all photos in this recap as a ZIP"
                        >
                          <Download size={14} strokeWidth={1.85} aria-hidden />
                          <span>
                            {isZipping
                              ? `Zipping ${flatImages.length}…`
                              : `Photos (${flatImages.length})`}
                          </span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoreActionsOpen(false);
                          void handleCopyRecapBrief();
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-[var(--spark-surface-2)] cursor-pointer"
                        style={{ color: "var(--spark-text)" }}
                        title="Copy a plain-text summary of this recap for Slack or email"
                      >
                        <Copy size={14} strokeWidth={1.85} aria-hidden />
                        <span>Copy Recap Brief</span>
                      </button>
                      {isClient && repeatHref ? (
                        <Link
                          role="menuitem"
                          to={repeatHref}
                          onClick={() => setMoreActionsOpen(false)}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left no-underline transition hover:bg-[var(--spark-surface-2)]"
                          style={{ color: "var(--spark-text)" }}
                        >
                          <CalendarPlus size={14} strokeWidth={1.85} aria-hidden />
                          <span>Rebook store →</span>
                        </Link>
                      ) : null}
                      {(tenantId || !isClient) ? (
                        <>
                          <div
                            role="separator"
                            className="my-1"
                            style={{ borderTop: "1px solid var(--spark-border)" }}
                          />
                          {tenantId ? (
                            <div
                              role="none"
                              className="px-1 py-0.5"
                              onClick={() => setMoreActionsOpen(false)}
                            >
                              <AskAiButton
                                tenantId={tenantId}
                                variant="ghost"
                                scope="recap"
                                recapId={String(recap.id)}
                                subjectLabel={displayRecapName || undefined}
                              />
                            </div>
                          ) : null}
                          {!isClient ? (
                            <div role="none" onClick={() => setMoreActionsOpen(false)}>
                              <Suspense fallback={null}>
                                <PushToPlanButton
                                  recapId={recap.id}
                                  kind="custom"
                                  recapName={recap.name}
                                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-[var(--spark-surface-2)] cursor-pointer"
                                  style={{
                                    background: "transparent",
                                    color: "var(--spark-text)",
                                    border: "none",
                                  }}
                                />
                              </Suspense>
                            </div>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Reason for edit (optional)"
                  aria-label="Reason for edit"
                  maxLength={500}
                  className="spark-input text-sm w-64"
                />
                <button
                  type="button"
                  onClick={exitEditMode}
                  disabled={isSavingValues || isApproving}
                  className="px-4 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap"
                  style={ghostBtn}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => saveValues()}
                  disabled={isSavingValues || isApproving}
                  className="px-4 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap"
                  style={
                    !recap.approved && !recap.archivedAt
                      ? {
                          ...ghostBtn,
                          opacity: isSavingValues || isApproving ? 0.5 : 1,
                        }
                      : {
                          ...limeBtn,
                          opacity: isSavingValues || isApproving ? 0.5 : 1,
                        }
                  }
                >
                  {isSavingValues ? "Saving…" : "Save changes"}
                </button>
                {!recap.approved && !recap.archivedAt && (
                  <button
                    type="button"
                    data-testid="recap-save-and-approve-btn"
                    onClick={handleSaveAndApprove}
                    disabled={
                      isSavingValues || isApproving || approvePhase !== "idle"
                    }
                    title={
                      queueInfo?.nextUnapproved
                        ? "Save edits, approve recap, and advance to the next unapproved recap (⌘↵ / Ctrl+Enter)"
                        : "Save edits and approve recap (⌘↵ / Ctrl+Enter)"
                    }
                    className="px-4 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap"
                    style={{
                      ...limeBtn,
                      opacity:
                        isSavingValues || isApproving || approvePhase !== "idle"
                          ? 0.5
                          : 1,
                    }}
                  >
                    {isSavingValues
                      ? "Saving…"
                      : isApproving || approvePhase === "pending"
                        ? "Approving…"
                        : queueInfo?.nextUnapproved
                          ? "Save, Approve & Next →"
                          : "Save & Approve"}
                  </button>
                )}
              </div>
            )}
          </div>

          {isClient && recap.approved ? (
            <Suspense fallback={null}>
              <RecapPhotoTrust recapId={recap.id} isCustom={true} />
            </Suspense>
          ) : null}

          {!isClient && (
            <Suspense fallback={null}>
              <RecapReviewChecks
                recapId={recap.id}
                isCustom={true}
                conversion={reviewConversionRow}
              />
            </Suspense>
          )}

          {!isClient && (
            <Suspense fallback={null}>
              <RecapReceiptsPanel recapId={recap.id} />
            </Suspense>
          )}

          {!isClient && (
            <section
              aria-label="Staff Review"
              data-no-print=""
              className="spark-card overflow-hidden print:hidden"
            >
              <button
                type="button"
                data-testid="recap-staff-review-toggle"
                aria-expanded={staffReviewOpen}
                aria-controls="recap-staff-review-panels"
                onClick={() => setStaffReviewOpen((open) => !open)}
                className="w-full flex items-center justify-between gap-3 px-4 py-2 text-left bg-transparent border-0 cursor-pointer transition hover:opacity-90"
                style={{ color: "var(--spark-text)" }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck
                    size={14}
                    strokeWidth={1.85}
                    style={{ color: "var(--spark-text-meta)" }}
                    aria-hidden
                  />
                  <p className="text-xs sm:text-sm font-semibold m-0 shrink-0">Staff Review</p>
                  <span
                    className="text-xs truncate hidden sm:inline"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    · Quality checks, photo reuse, AI QA, featured photos &amp; shelf audit
                  </span>
                </div>
                <span
                  className="inline-flex items-center gap-1 text-xs font-medium shrink-0"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  <span>{staffReviewOpen ? "Hide" : "Inspect"}</span>
                  <ChevronDown
                    size={14}
                    strokeWidth={2}
                    className={`transition-transform duration-150 ${staffReviewOpen ? "rotate-180" : ""}`}
                    aria-hidden
                  />
                </span>
              </button>
              {staffReviewOpen ? (
                <div
                  id="recap-staff-review-panels"
                  className="divide-y border-t"
                  style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
                >
                  <ErrorBoundary fallback={null}>
                    <Suspense fallback={null}>
                      <RecapReviewFlagCountSync
                        recapId={recap.id}
                        isCustom={true}
                        conversion={reviewConversionRow}
                        onCountChange={setActiveReviewFlagCount}
                      />
                    </Suspense>
                  </ErrorBoundary>
                  <div className="p-4 space-y-2">
                    <div
                      data-review-warnings={activeReviewFlagCount}
                      className={
                        activeReviewFlagCount > 0
                          ? "rounded-[18px] ring-1 ring-amber-500/35 opacity-95"
                          : undefined
                      }
                    >
                      <Suspense fallback={null}>
                        <RecapQualityPanel recapId={recap.id} isCustom={true} />
                      </Suspense>
                    </div>
                    {activeReviewFlagCount > 0 ? (
                      <p
                        className="text-xs m-0 px-1 font-medium"
                        style={{ color: "var(--spark-flag-ink, var(--spark-orange))" }}
                      >
                        Photo &amp; fields completeness score — {activeReviewFlagCount}{" "}
                        active review check{activeReviewFlagCount === 1 ? "" : "s"} above
                        still need a look.
                      </p>
                    ) : null}
                  </div>
                  <div className="p-4">
                    <Suspense fallback={null}>
                      <RecapPhotoReusePanel recapId={recap.id} isCustom />
                    </Suspense>
                  </div>
                  <div className="p-4">
                    <Suspense fallback={null}>
                      <RecapAiQaCard
                        recapId={recap.id}
                        isCustom={true}
                        activeFlagCount={activeReviewFlagCount}
                        presentPhotoCategories={flatImages
                          .map((f) => f.fileRecapCategory?.name ?? "")
                          .filter(Boolean)}
                      />
                    </Suspense>
                  </div>
                  <div className="p-4">
                    <Suspense fallback={null}>
                      <RecapBestPhotosPanel recapId={recap.id} />
                    </Suspense>
                  </div>
                  <div className="p-4">
                    <Suspense fallback={null}>
                      <RecapShelfPanel recapId={recap.id} />
                    </Suspense>
                  </div>
                </div>
              ) : null}
            </section>
          )}

          <RecapDocument status={recap.approved ? "APPROVED" : "DRAFT"}>
          <div className="space-y-4">
          <div className="spark-card p-4 sm:p-5">
            <div className="flex items-start justify-between flex-wrap gap-3">
              <div>
                <p
                  className="mono text-xs uppercase font-semibold mb-1.5 m-0"
                  style={{
                    letterSpacing: "0.14em",
                    color: "var(--recap-muted, #5c6154)",
                  }}
                >
                  Recap Detail
                </p>
                {((!isClient && recap.customRecapTemplate?.name) ||
                  recap.late ||
                  recap.incomplete ||
                  recap.isThirdParty ||
                  (!isClient && recap.sourceLabel) ||
                  recap.coActivation?.brandNames?.length ||
                  (!isClient && lastEditedNote)) ? (
                  <div className="flex items-center gap-2 flex-wrap mb-1.5">
                    {!isClient && recap.customRecapTemplate?.name && (
                      <span
                        className="chip recap-program-chip is-selected"
                        aria-current="true"
                      >
                        {formatTemplatePillName(recap.customRecapTemplate.name)}
                      </span>
                    )}
                    {recap.late && <span className="chip chip-orange">LATE</span>}
                    {recap.incomplete && (
                      <span className="chip chip-orange">INCOMPLETE</span>
                    )}
                    {recap.isThirdParty ? <ThirdPartyRecapBadge notInTotals={recap.excludeFromAggregates} /> : null}
                    {!isClient ? <RecapSourceBadge label={recap.sourceLabel} /> : null}
                    <RecapSourceBadge label={coActivationLabel(recap.coActivation?.brandNames)} />
                    {!isClient && lastEditedNote ? (
                      <button
                        type="button"
                        onClick={() => {
                          setHistoryMounted(true);
                          setHistoryOpen(true);
                        }}
                        className="chip recap-edited-chip"
                        title="Admin only. See staff corrections and original BA values."
                        data-no-print=""
                      >
                        {lastEditedNote} · History
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {isEditingValues ? (
                  <input
                    value={editedName}
                    onChange={(e) => setEditedName(e.target.value)}
                    placeholder="Recap title"
                    aria-label="Recap title"
                    className="spark-input w-full max-w-xl text-2xl font-bold"
                  />
                ) : (
                  <h1
                    className="editorial-serif text-3xl font-medium"
                    style={{ letterSpacing: "-0.02em" }}
                  >
                    {displayRecapName}
                  </h1>
                )}
                <p className="mt-1 recap-doc-kicker">
                  Field recap
                  {" · "}
                  {place || "—"}
                  {" · "}
                  {formatDate(recap.event?.date ?? recap.eventDate ?? null)}
                </p>
              </div>
            </div>
          </div>

          {/* Photos first: the recap leads with what the activation looked
              like. Up to five photos; any tile opens the full-size viewer,
              the last one jumps to the Photos tab when there are more. */}
          {!isEditingValues && flatImages.length > 0 ? (
            <div
              className="grid gap-2"
              data-no-print=""
              style={{
                // 1 photo: full width. 2: side by side. 3: one large + two
                // stacked. 4+: one large + a 2×2 block (the 4th spans the
                // bottom row when there are exactly four).
                gridTemplateColumns:
                  flatImages.length === 1
                    ? "1fr"
                    : flatImages.length === 2
                      ? "repeat(2, minmax(0, 1fr))"
                      : flatImages.length === 3
                        ? "repeat(3, minmax(0, 1fr))"
                        : "repeat(4, minmax(0, 1fr))",
                gridAutoRows:
                  flatImages.length <= 2
                    ? "minmax(220px, 42vh)"
                    : "minmax(110px, 19vh)",
              }}
            >
              {flatImages.slice(0, 5).map((file, i) => {
                const src = displaySrc(file);
                const more = i === 4 ? flatImages.length - 5 : 0;
                const lead = i === 0 && flatImages.length > 2;
                const wide = flatImages.length === 4 && i === 3;
                return (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() =>
                      more > 0 ? setDetailTab("photos") : setPreviewIndex(i)
                    }
                    aria-label={
                      more > 0
                        ? `See all ${flatImages.length} photos`
                        : `Open photo ${i + 1} of ${flatImages.length}`
                    }
                    className="relative overflow-hidden rounded-xl"
                    style={{
                      gridColumn: lead || wide ? "span 2" : undefined,
                      gridRow: lead ? "span 2" : undefined,
                      background: "var(--spark-surface-2, rgba(20, 22, 15, 0.06))",
                      padding: 0,
                      border: "none",
                      cursor: "pointer",
                    }}
                  >
                    <RecapPhotoImg
                      displayUrl={src}
                      rawUrl={rawSrc(file)}
                      width={800}
                      eager
                      alt={file.name || "Recap photo"}
                      className="w-full h-full"
                      imgClassName={more > 0 ? "blur-[2px] scale-105" : undefined}
                    />
                    {more > 0 ? (
                      <span
                        className="absolute inset-0 grid place-items-center text-base font-semibold backdrop-blur-[2px]"
                        style={{
                          background: "rgba(10, 11, 13, 0.52)",
                          color: "#ffffff",
                          textShadow: "0 1px 4px rgba(0, 0, 0, 0.45)",
                        }}
                      >
                        +{more} more
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}

          <RecapDetailChrome>
            <RecapDetailTabs
              value={detailTab}
              onChange={setDetailTab}
              photoCount={flatImages.length}
            />

            {!isEditingValues && (() => {
              const peopleEngagedCount =
                typeof recap.peopleEngaged === "number" && recap.peopleEngaged > 0
                  ? recap.peopleEngaged
                  : null;
              const usePeopleEngaged =
                (recap.totalEngagements == null || recap.totalEngagements === 0) &&
                peopleEngagedCount != null;
              const primaryLabel = usePeopleEngaged ? "People engaged" : "Engagements";
              const primaryValue = usePeopleEngaged
                ? peopleEngagedCount
                : recap.totalEngagements;
              const primaryPositive =
                typeof primaryValue === "number" && primaryValue > 0;
              return (
                <RecapKpiStrip
                  items={[
                    {
                      label: primaryLabel,
                      value:
                        typeof primaryValue === "number"
                          ? primaryValue.toLocaleString()
                          : "—",
                      glow: primaryPositive,
                    },
                    ...(recap.customRecapProductSample &&
                    recap.customRecapProductSample.length > 0
                      ? [
                          {
                            label: qtyLabels.total || "Units sampled",
                            value: recap.customRecapProductSample
                              .reduce((sum, s) => sum + (s.quantity ?? 0), 0)
                              .toLocaleString(),
                          },
                        ]
                      : []),
                    {
                      label: "Photos",
                      value: String(flatImages.length),
                    },
                  ]}
                />
              );
            })()}
          </RecapDetailChrome>

          <RecapDetailPanel
            active={isRecapBodyTab(detailTab) || isEditingValues}
          >
          {!isClient && retailerProposal && !recap.isThirdParty ? (
            <Suspense fallback={null}>
              <RetailerSuggestion
                key={retailerProposal.id}
                recapId={recap.id}
                proposal={retailerProposal}
                acceptOnApprove={acceptStoreOnApprove}
                onAcceptOnApproveChange={setAcceptStoreChoice}
                approved={Boolean(recap.approved)}
              />
            </Suspense>
          ) : null}

          {!isClient && recap.isThirdParty ? (
            <Suspense fallback={null}>
              <ThirdPartyStoreMap
                recapId={recap.id}
                typedName={recap.typedStoreName || recap.eventRetailer || ""}
                typedAddress={recap.typedStoreAddress || recap.eventAddress || ""}
                status={recap.storeMappingStatus || ""}
                suggestions={recap.storeSuggestions}
                mappedRetailerName={recap.retailer?.name ?? null}
              />
            </Suspense>
          ) : null}
          {/* ======================================================
          KPI GRID + FIELD BODY (full Overview read)
          ====================================================== */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
            <KpiCardContainer
              title="Information"
              icon={<Users className="w-3.5 h-3.5" style={lime} />}
            >
              <div className="space-y-4">
                {/* Ambassador editor (edit mode) — reuses the same
                    AmbassadorPicker the create form uses: pick a roster BA,
                    write in an external name, or inline-create a new BA.
                    Seeded from the recap on enter-edit; the picked id is
                    saved as ambassadorId in saveValues. */}
                {isEditingValues ? (
                  <div className="space-y-3 rounded-xl p-3" style={inset}>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        className="checkbox checkbox-xs"
                        style={{ accentColor: "var(--spark-orange)" }}
                        checked={editedFillingForAmbassador}
                        onChange={(e) => {
                          setEditedFillingForAmbassador(e.target.checked);
                          // Toggling off clears any half-picked selection so
                          // the save doesn't carry a stale BA.
                          if (!e.target.checked) {
                            setEditedAmbassadorId("");
                            setEditedAmbassadorName("");
                            setEditedExternalBaName("");
                          }
                        }}
                      />
                      <span className="text-sm font-medium">
                        Ambassador / Filling for BA
                      </span>
                    </label>
                    {editedFillingForAmbassador && (
                      /* Local boundary so a picker query error (a permission/
                         network hiccup loading the roster) shows a contained
                         message instead of unmounting the whole edit form and
                         losing the admin's in-progress edits. The route also
                         has a boundary; this keeps the rest of the edit
                         intact. */
                      <ErrorBoundary>
                        <Suspense
                        fallback={
                          <div className="text-sm" style={muted}>
                            Loading ambassadors…
                          </div>
                        }
                      >
                        <AmbassadorPicker
                          tenantId={tenantId || null}
                          selectedId={editedAmbassadorId}
                          selectedName={editedAmbassadorName}
                          externalName={editedExternalBaName}
                          onSelect={(id, name) => {
                            setEditedAmbassadorId(id);
                            setEditedAmbassadorName(name);
                            setEditedExternalBaName("");
                          }}
                          onUseExternal={(name) => {
                            setEditedExternalBaName(name);
                            setEditedAmbassadorId("");
                            setEditedAmbassadorName("");
                          }}
                          onClear={() => {
                            setEditedAmbassadorId("");
                            setEditedAmbassadorName("");
                            setEditedExternalBaName("");
                          }}
                        />
                        </Suspense>
                      </ErrorBoundary>
                    )}
                  </div>
                ) : (
                <div className="flex items-center gap-3">
                  {/* Ambassador if linked, else the free-text external BA
                      name (sub-contractor / not-yet-onboarded worker). A
                      linked Ambassador always wins (set server-side), so we
                      only fall back to externalBaName when there's no FK. */}
                  {recap.ambassador ? (
                    <>
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center font-medium uppercase"
                        style={inset}
                      >
                        {recap.ambassador?.user?.firstName?.[0]}
                      </div>
                      <div>
                        <p className="font-medium">
                          {baLabel(
                            [
                              recap.ambassador?.user?.firstName,
                              recap.ambassador?.user?.lastName,
                            ]
                              .filter(Boolean)
                              .join(" "),
                          )}
                        </p>
                        <p className="text-sm" style={muted}>
                          {recap.isThirdParty
                            ? "3rd-party agency"
                            : "Ambassador"}
                        </p>
                      </div>
                    </>
                  ) : recap.externalBaName ? (
                    <>
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center font-medium uppercase"
                        style={inset}
                      >
                        {recap.externalBaName[0]}
                      </div>
                      <div>
                        <p className="font-medium">{baLabel(recap.externalBaName)}</p>
                        <p className="text-sm" style={muted}>
                          {recap.isThirdParty
                            ? "3rd-party agency"
                            : "Ambassador (external)"}
                        </p>
                      </div>
                    </>
                  ) : isEditingValues ? (
                    <>
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center font-medium uppercase"
                        style={inset}
                      >
                        —
                      </div>
                      <div>
                        <p className="font-medium">—</p>
                        <p className="text-sm" style={muted}>
                          Ambassador
                        </p>
                      </div>
                    </>
                  ) : null}
                </div>
                )}
                {(
                  [
                    ["Job", recap.job?.name],
                    ["Retailer", recap.eventRetailer ?? recap.retailer?.name],
                    ["Venue", recap.eventVenue],
                    ["Address", recap.eventAddress],
                    [
                      "City / State",
                      recap.eventCity || recap.eventState
                        ? [recap.eventCity, recap.eventState]
                            .filter(Boolean)
                            .join(", ")
                        : "",
                    ],
                    [
                      "Event Date",
                      formatDate(recap.eventDate ?? recap.event?.date ?? null),
                    ],
                    [
                      "Submitted At",
                      // An instant, not a calendar day: convert, don't slice.
                      formatInstantDate(recap.submittedAt ?? recap.createdAt ?? null),
                    ],
                  ] as [string, string | null | undefined][]
                )
                  .filter(([, value]) => isEditingValues || Boolean(value && value !== "—"))
                  .map(([label, value]) => (
                    <div
                      key={label}
                      className="flex justify-between items-center py-2"
                      style={hairline}
                    >
                      <span className="text-sm" style={muted}>
                        {label === "Address" ? (
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 opacity-60" />
                            Address
                          </span>
                        ) : label === "Event Date" ? (
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 opacity-60" />
                            Event Date
                          </span>
                        ) : (
                          label
                        )}
                      </span>
                      <span className="font-medium text-right">
                        {label === "Retailer" && value && !isEditingValues ? (
                          <RecapStoreLink tenantId={tenantId} recapId={recap.uuid}>
                            {value}
                          </RecapStoreLink>
                        ) : (
                          value || "—"
                        )}
                      </span>
                    </div>
                  ))}
              </div>
            </KpiCardContainer>

            <KpiCardContainer
              title="Metrics"
              icon={<Goal className="w-3.5 h-3.5" style={lime} />}
            >
              <div className="space-y-4">
                <div className="flex justify-between items-center rounded-lg p-3" style={inset}>
                  <span className="text-sm">Total Engagements</span>
                  {isEditingValues ? (
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      className="spark-input w-24 text-right text-sm"
                      value={editedTotalEngagements}
                      onChange={(e) => {
                        setEditedTotalEngagements(e.target.value);
                        setEngagementsTouched(true);
                      }}
                      aria-label="Total engagements"
                    />
                  ) : (
                    <span
                      className="text-xl font-bold tab-num"
                      style={
                        typeof recap.totalEngagements === "number" &&
                        recap.totalEngagements > 0
                          ? lime
                          : { color: "var(--recap-text, #14160f)" }
                      }
                    >
                      {recap.totalEngagements ?? "—"}
                    </span>
                  )}
                </div>
                {!isEditingValues &&
                (recap.totalEngagements == null || recap.totalEngagements === 0) &&
                typeof recap.peopleEngaged === "number" &&
                recap.peopleEngaged > 0 ? (
                  <div className="flex justify-between items-center rounded-lg p-3" style={inset}>
                    <span className="text-sm">People engaged</span>
                    <span className="text-xl font-bold tab-num" style={lime}>
                      {recap.peopleEngaged.toLocaleString()}
                    </span>
                  </div>
                ) : null}
                <div className="flex justify-between items-center p-3 rounded-lg" style={inset}>
                  <span className="text-sm">Corporate Card Used</span>
                  {isEditingValues ? (
                    <input
                      type="checkbox"
                      className="checkbox checkbox-xs"
                      style={{ accentColor: "var(--spark-orange)" }}
                      checked={editedUsedCorpoCard}
                      onChange={(e) => setEditedUsedCorpoCard(e.target.checked)}
                      aria-label="Corporate card used"
                    />
                  ) : (
                    <span
                      className={`chip ${recap.usedCorpoCard ? "chip-lime" : "chip-muted"}`}
                    >
                      {recap.usedCorpoCard ? "Yes" : "No"}
                    </span>
                  )}
                </div>
                {/* Read-only mirror of the typed boolean. In edit mode the
                    Ambassador / Filling-for editor in the Information card
                    owns this, so we hide the stale badge to avoid showing two
                    competing values. */}
                {!isEditingValues && (
                  <div className="flex justify-between items-center p-3 rounded-lg" style={inset}>
                    <span className="text-sm">Filling for Ambassador</span>
                    <span
                      className={`chip ${recap.fillingForAmbassador ? "chip-lime" : "chip-muted"}`}
                    >
                      {recap.fillingForAmbassador ? "Yes" : "No"}
                    </span>
                  </div>
                )}
              </div>
            </KpiCardContainer>

            {recap.customRecapSalePerformance &&
              recap.customRecapSalePerformance.length > 0 && (
                <KpiCardContainer
                  title="Sales Performance"
                  className="md:col-span-2"
                  icon={<ShoppingCart className="w-3.5 h-3.5" style={lime} />}
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {recap.customRecapSalePerformance.map((sale) => (
                      <div
                        key={sale.id}
                        className="rounded-xl p-4 space-y-2"
                        style={inset}
                      >
                        <div className="flex items-center gap-3">
                          {sale.product?.image && (
                            <div className="w-12 h-12 bg-white rounded-lg p-1">
                              <img
                                src={sale.product.image}
                                alt={sale.product.name}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-contain"
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                              />
                            </div>
                          )}
                          <p className="font-semibold">
                            {formatRecapProductName(sale.product?.name ?? "—")}
                          </p>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span style={muted}>
                            Type: {sale.typeOfGood?.name ?? "—"}
                          </span>
                          <span className="font-bold tab-num" style={lime}>
                            ${sale.price?.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </KpiCardContainer>
              )}

            {isEditingValues ? (
              <KpiCardContainer
                title="Product Samples"
                className="md:col-span-2"
                icon={<Package className="w-3.5 h-3.5" style={lime} />}
              >
                <p className="text-sm mb-3" style={muted}>
                  Mark which products were sampled and how many units went
                  out. Leave a product at 0 if none did. Saved when you hit
                  “Save changes”.
                </p>
                <Suspense
                  fallback={
                    <p className="text-sm italic" style={faint}>
                      Loading products…
                    </p>
                  }
                >
                  <ProductSamplesEditor
                    tenantId={tenantId}
                    quantities={editedSampleQtys}
                    allowedProductTypes={allowedSampleProductTypes}
                    existingSamples={recap.customRecapProductSample}
                    onChange={(productId, v) =>
                      setEditedSampleQtys((prev) => ({
                        ...prev,
                        [productId]: v,
                      }))
                    }
                  />
                </Suspense>
              </KpiCardContainer>
            ) : (
              recap.customRecapProductSample &&
              recap.customRecapProductSample.length > 0 && (
                <KpiCardContainer
                  title="Product Samples"
                  className="md:col-span-2"
                  icon={<Package className="w-3.5 h-3.5" style={lime} />}
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {recap.customRecapProductSample.map((sample) => (
                      <div
                        key={sample.id}
                        className="rounded-xl p-4 space-y-2"
                        style={inset}
                      >
                        <div className="flex items-center gap-3">
                          {sample.product?.image && (
                            <div className="w-12 h-12 bg-white rounded-lg p-1">
                              <img
                                src={sample.product.image}
                                alt={sample.product.name}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-contain"
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                              />
                            </div>
                          )}
                          <p className="font-semibold">
                            {formatRecapProductName(sample.product?.name ?? "—")}
                          </p>
                        </div>
                        <div className="flex justify-between items-center text-sm pt-2">
                          <span style={muted}>
                            {qtyLabels.perSku || "Quantity Distributed"}
                          </span>
                          <span className="mono" style={lime}>
                            {sample.quantity}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </KpiCardContainer>
              )
            )}

            {customFieldsBySection.map((section) => {
              const visibleFields = isEditingValues
                ? section.fields
                : section.fields.filter(customFieldHasDisplayValue);
              if (visibleFields.length === 0) return null;
              return (
              <KpiCardContainer
                key={section.name}
                title={section.name}
                className="md:col-span-2"
                icon={<List className="w-3.5 h-3.5" style={lime} />}
              >
                {(() => {
                  const metricFields = visibleFields.filter((field) => {
                    const kind = customFieldKind(field.customFieldType?.name);
                    if (
                      kind === "image" ||
                      kind === "signature" ||
                      kind === "select" ||
                      kind === "multiselect" ||
                      isDropOffLocationsField(field)
                    ) {
                      return false;
                    }
                    const fieldId = String(field.id);
                    const displayValue = isEditingValues
                      ? (editedValues[fieldId] ?? field.value ?? "")
                      : (field.value ?? "");
                    return isCompactRecapMetricRow(displayValue, {
                      label: field.name,
                      sectionName: section.name,
                      fieldKind: kind,
                    });
                  });
                  const blockFields = visibleFields.filter(
                    (field) => !metricFields.includes(field),
                  );
                  return (
                    <>
                      {metricFields.length > 0 && (
                        <RecapFieldStack>
                          {metricFields.map((field) => {
                            const fieldId = String(field.id);
                            return (
                              <RecapFieldRow key={field.id} label={field.name}>
                                {isEditingValues ? (
                                  isSpendAmountField({
                                    name: field.name,
                                    type: field.customFieldType?.name,
                                  }) ? (
                                    <SpendAmountInput
                                      value={editedValues[fieldId] ?? ""}
                                      onChange={(v) =>
                                        setEditedValues((prev) => ({
                                          ...prev,
                                          [fieldId]: v,
                                        }))
                                      }
                                      inputClassName="spark-input w-28 text-right text-sm"
                                      ariaLabel={field.name ?? "Spend amount"}
                                      hint={false}
                                    />
                                  ) : isLetterType(field.customFieldType?.name) ? (
                                    <input
                                      type="text"
                                      maxLength={1}
                                      aria-label={field.name ?? "Last initial"}
                                      autoCapitalize="characters"
                                      value={editedValues[fieldId] ?? ""}
                                      onChange={(e) =>
                                        setEditedValues((prev) => ({
                                          ...prev,
                                          [fieldId]: letterValue(e.target.value),
                                        }))
                                      }
                                      className="spark-input w-16 text-right text-sm uppercase"
                                    />
                                  ) : (
                                  <input
                                    type="text"
                                    value={editedValues[fieldId] ?? ""}
                                    onChange={(e) =>
                                      setEditedValues((prev) => ({
                                        ...prev,
                                        [fieldId]: e.target.value,
                                      }))
                                    }
                                    className="spark-input w-28 text-right text-sm"
                                  />
                                  )
                                ) : (
                                  field.value || "—"
                                )}
                              </RecapFieldRow>
                            );
                          })}
                        </RecapFieldStack>
                      )}
                      {blockFields.length > 0 && (
                        <div
                          className={`grid grid-cols-1 xl:grid-cols-2 gap-4 ${
                            metricFields.length > 0 ? "mt-4" : ""
                          }`}
                        >
                          {blockFields.map((field) => {
                    const fieldId = String(field.id);
                    const displayValue = isEditingValues
                      ? (editedValues[fieldId] ?? field.value ?? "")
                      : (field.value ?? "");
                    const kind = customFieldKind(
                      field.customFieldType?.name,
                    );

                    // ── DROP-OFF LOCATIONS (Product Seeding repeater) ─
                    if (isDropOffLocationsField(field)) {
                      return (
                        <div
                          key={field.id}
                          className="rounded-xl p-4 space-y-2 xl:col-span-2"
                          style={inset}
                        >
                          {!recapLabelsMatch(field.name, section.name) && (
                            <RecapFieldBlockLabel label={field.name} />
                          )}
                          {isEditingValues ? (
                            <Suspense
                              fallback={
                                <p className="text-sm" style={faint}>
                                  Loading products…
                                </p>
                              }
                            >
                              <DropOffLocationsEditBridge
                                value={displayValue}
                                onChange={(v) =>
                                  setEditedValues((prev) => ({
                                    ...prev,
                                    [fieldId]: v,
                                  }))
                                }
                                tenantId={tenantId || null}
                                label={field.name ?? "Drop-off Locations"}
                              />
                            </Suspense>
                          ) : (
                            <DropOffLocationsReadout value={displayValue} />
                          )}
                        </div>
                      );
                    }

                    if (kind === "signature" || isSignatureType(field.customFieldType?.name)) {
                      const src = signatureSrc(displayValue);
                      return (
                        <div
                          key={field.id}
                          className="rounded-xl p-4 space-y-2 xl:col-span-2"
                          style={inset}
                        >
                          {!recapLabelsMatch(field.name, section.name) && (
                            <RecapFieldBlockLabel label={field.name} />
                          )}
                          {isEditingValues ? (
                            <Suspense
                              fallback={
                                <div
                                  className="min-h-[140px] rounded-lg spark-skeleton-bar"
                                  aria-hidden="true"
                                />
                              }
                            >
                              <SignaturePad
                                value={src ?? ""}
                                onChange={(v) =>
                                  setEditedValues((prev) => ({
                                    ...prev,
                                    [fieldId]: v,
                                  }))
                                }
                                helperColor="var(--recap-text, #14160f)"
                              />
                            </Suspense>
                          ) : src ? (
                            <img
                              src={src}
                              alt={field.name ?? "Signature"}
                              className="max-h-40 w-auto rounded-lg bg-white object-contain"
                              style={{ border: "1px solid #1c1917" }}
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                            />
                          ) : (
                            <p className="text-sm md:text-base" style={{ color: "var(--recap-text, #14160f)" }}>
                              —
                            </p>
                          )}
                        </div>
                      );
                    }

                    // ── IMAGE field ────────────────────────────────
                    // The field's value is a GCS blob path (or full URL);
                    // recapFileUrl() resolves it to something <img src>
                    // can load. In read mode show the image (or a dash);
                    // in edit mode show it plus an upload/replace + clear
                    // control. Uploading writes the new blob path into
                    // editedValues so the existing saveValues mutation
                    // persists it as this field's CustomFieldValue —
                    // exactly mirroring how SparkRecapCreate captures
                    // image fields via the GCS upload flow.
                    if (kind === "image") {
                      // Prefer the server-resolved URL for the saved value:
                      // once the bucket is private a URL built from the raw
                      // key 403s. A just-uploaded (unsaved) key has no
                      // mediaUrl yet and keeps the old resolution.
                      const serverMediaUrl =
                        field.mediaUrl && displayValue === field.value
                          ? field.mediaUrl
                          : null;
                      const imgSrc = displayValue
                        ? serverMediaUrl || recapDisplayUrl(displayValue)
                        : "";
                      // One photo surface: empty IMAGE fields stay out of
                      // read mode when the Photos gallery already has files
                      // (or when the field is blank).
                      if (!isEditingValues && !imgSrc) return null;
                      return (
                        <div
                          key={field.id}
                          className="rounded-xl p-4 space-y-3 xl:col-span-2"
                          style={inset}
                        >
                          {!recapLabelsMatch(field.name, section.name) && (
                            <RecapFieldBlockLabel label={field.name} />
                          )}
                          {imgSrc ? (
                            <RecapPhotoImg
                              displayUrl={imgSrc}
                              rawUrl={serverMediaUrl || recapFileUrl(displayValue)}
                              width={400}
                              eager
                              fit="contain"
                              alt={field.name ?? "Field image"}
                              className="max-h-64 min-h-[120px] w-full max-w-md rounded-lg"
                              style={inset}
                            />
                          ) : fieldId === firstEmptyImageFieldId &&
                            flatImages.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {flatImages.slice(0, 8).map((f) => {
                                const src = displaySrc(f);
                                if (!src) return null;
                                return (
                                  <RecapPhotoImg
                                    key={f.id}
                                    displayUrl={src}
                                    rawUrl={rawSrc(f)}
                                    width={400}
                                    eager
                                    fit="contain"
                                    alt={f.name ?? "Recap photo"}
                                    className="h-40 w-40 rounded-lg"
                                    style={inset}
                                  />
                                );
                              })}
                            </div>
                          ) : isEditingValues ? (
                            <p className="text-sm italic" style={faint}>
                              No image yet
                            </p>
                          ) : null}
                          {isEditingValues && recap.uuid && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {/* Generic image-field uploader. Use the
                                  "photo" category (NOT "receipt") so the
                                  blob isn't tagged/labeled as a receipt on
                                  non-receipt fields, and label it from the
                                  field name ("Table setup pictures",
                                  "Sampling pictures (photos)", …) so every
                                  image field no longer reads "Upload
                                  receipt". */}
                              <Suspense fallback={null}>
                                <RecapUploader
                                  recapUuid={recap.uuid}
                                  category="photo"
                                  label={`Upload ${field.name ?? "photo"}`}
                                  onUploaded={(blobName) =>
                                    setEditedValues((prev) => ({
                                      ...prev,
                                      [fieldId]: blobName,
                                    }))
                                  }
                                />
                              </Suspense>
                              {displayValue && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditedValues((prev) => ({
                                      ...prev,
                                      [fieldId]: "",
                                    }))
                                  }
                                  className="px-3 py-1.5 rounded-xl text-sm font-semibold transition"
                                  style={dangerBtn}
                                  title="Remove the image from this field"
                                >
                                  <XIcon className="w-4 h-4" />
                                  Clear
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    }

                    // ── SELECT / MULTISELECT (choice) field ────────
                    // Options live on field.options (admin-defined). A
                    // single-select stores the chosen option string; a
                    // multiselect stores a JSON array of strings. Read mode
                    // shows the choice(s) as chips; edit mode offers the same
                    // control as the fill form (native <select> / toggle
                    // chips) so the value round-trips through saveValues.
                    if (kind === "select" || kind === "multiselect") {
                      const options = field.options ?? [];
                      const selected = parseChoiceList(displayValue);
                      const { unlistedSelected } =
                        splitChoiceOptionsWithUnlisted(options, selected);
                      const isSampledField = isProductsSampledMultiselect({
                        name: field.name,
                        type: field.customFieldType?.name,
                      });
                      const applyNextMultiselect = (
                        next: string[],
                        removedOpts: string[],
                      ) => {
                        setEditedValues((prev) => ({
                          ...prev,
                          [fieldId]: JSON.stringify(next),
                        }));
                        if (isSampledField && removedOpts.length > 0) {
                          const remainingSkus = new Set(
                            next.map((s) =>
                              optionSkuName(s).trim().toLowerCase(),
                            ),
                          );
                          const removedSkus = new Set(
                            removedOpts.map((s) =>
                              optionSkuName(s).trim().toLowerCase(),
                            ),
                          );
                          const matchingIds = (
                            recap?.customRecapProductSample ?? []
                          )
                            .filter((s) => {
                              const sku = (s?.product?.name ?? "")
                                .trim()
                                .toLowerCase();
                              return (
                                Boolean(s?.product?.id) &&
                                Boolean(sku) &&
                                removedSkus.has(sku) &&
                                !remainingSkus.has(sku)
                              );
                            })
                            .map((s) => String(s.product!.id));
                          if (matchingIds.length > 0) {
                            setEditedSampleQtys((prev) => {
                              const updated = { ...prev };
                              for (const pid of matchingIds) {
                                updated[pid] = "";
                              }
                              return updated;
                            });
                          }
                        }
                      };
                      const staleSingle =
                        kind === "select" &&
                        Boolean(selected[0]) &&
                        !options.includes(selected[0])
                          ? selected[0]
                          : null;
                      return (
                        <div
                          key={field.id}
                          className="rounded-xl p-4 space-y-2"
                          style={inset}
                        >
                          {!recapLabelsMatch(field.name, section.name) && (
                            <RecapFieldBlockLabel label={field.name} />
                          )}
                          {isEditingValues ? (
                            kind === "select" ? (
                              <select
                                value={selected[0] ?? ""}
                                onChange={(e) =>
                                  setEditedValues((prev) => ({
                                    ...prev,
                                    [fieldId]: e.target.value,
                                  }))
                                }
                                className="spark-input w-full text-sm md:text-base"
                              >
                                <option value="">Select…</option>
                                {staleSingle ? (
                                  <option value={staleSingle}>
                                    {staleSingle} (not in template)
                                  </option>
                                ) : null}
                                {options.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <div className="space-y-2.5">
                                {unlistedSelected.length > 0 ? (
                                  <div
                                    data-testid="recap-unlisted-choices-box"
                                    className="rounded-lg p-3 space-y-2"
                                    style={{
                                      background:
                                        "var(--spark-warn-bg, rgba(239, 90, 42, 0.08))",
                                      border:
                                        "1px solid var(--spark-warn-border, rgba(239, 90, 42, 0.28))",
                                    }}
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span
                                        className="text-xs font-semibold"
                                        style={{
                                          color:
                                            "var(--spark-warn-ink, var(--spark-text))",
                                        }}
                                      >
                                        Selected outside this template (
                                        {unlistedSelected.length}). Click to
                                        unmark
                                      </span>
                                      <button
                                        type="button"
                                        data-testid="recap-remove-unlisted-choices-btn"
                                        onClick={() =>
                                          applyNextMultiselect(
                                            selected.filter((s) =>
                                              options.includes(s),
                                            ),
                                            unlistedSelected,
                                          )
                                        }
                                        className="px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer"
                                        style={dangerBtn}
                                      >
                                        Remove unlisted (
                                        {unlistedSelected.length})
                                      </button>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                      {unlistedSelected.map((unlistedOpt) => (
                                        <button
                                          key={unlistedOpt}
                                          type="button"
                                          aria-pressed={true}
                                          title={`Remove ${unlistedOpt}`}
                                          onClick={() =>
                                            applyNextMultiselect(
                                              selected.filter(
                                                (s) => s !== unlistedOpt,
                                              ),
                                              [unlistedOpt],
                                            )
                                          }
                                          className="recap-option-chip is-selected inline-flex items-center gap-1.5"
                                        >
                                          <span>{unlistedOpt}</span>
                                          <XIcon
                                            className="w-3.5 h-3.5 shrink-0"
                                            aria-hidden="true"
                                          />
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                ) : null}
                                <div className="flex flex-wrap gap-2">
                                  {options.map((opt) => {
                                    const isOn = selected.includes(opt);
                                    return (
                                      <button
                                        key={opt}
                                        type="button"
                                        aria-pressed={isOn}
                                        onClick={() => {
                                          const next = isOn
                                            ? selected.filter((s) => s !== opt)
                                            : [...selected, opt];
                                          applyNextMultiselect(
                                            next,
                                            isOn ? [opt] : [],
                                          );
                                        }}
                                        className={`recap-option-chip${isOn ? " is-selected" : ""}`}
                                      >
                                        {opt}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )
                          ) : selected.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {selected.map((v) => (
                                <RecapChoiceChip key={v} label={v} />
                              ))}
                            </div>
                          ) : (
                            <p className="text-sm md:text-base" style={faint}>
                              —
                            </p>
                          )}
                        </div>
                      );
                    }

                    // ── TEXT / NUMBER / LONGTEXT field ─────────────
                    const isLongText =
                      Boolean(displayValue) &&
                      !isCompactRecapMetricRow(displayValue, {
                        label: field.name,
                        sectionName: section.name,
                        fieldKind: kind,
                      });
                    // Render a multiline textarea for long values
                    // (notes / observations) and a single-line input
                    // for short ones (numbers / labels). Both bound
                    // to the same edited-values map.
                    const useTextarea = isLongText || displayValue.length > 50;
                    return (
                      <div
                        key={field.id}
                        className={`rounded-xl p-4 space-y-2 ${isLongText ? "xl:col-span-2" : ""}`}
                        style={inset}
                      >
                        {!recapLabelsMatch(field.name, section.name) && (
                          <RecapFieldBlockLabel label={field.name} />
                        )}
                        {isEditingValues ? (
                          useTextarea ? (
                            <textarea
                              value={editedValues[fieldId] ?? ""}
                              onChange={(e) =>
                                setEditedValues((prev) => ({
                                  ...prev,
                                  [fieldId]: e.target.value,
                                }))
                              }
                              rows={Math.min(
                                10,
                                Math.max(
                                  2,
                                  Math.ceil(
                                    Math.max(
                                      displayValue.length,
                                      ((field as { placeholder?: string | null }).placeholder || "").length,
                                    ) / 60,
                                  ),
                                ),
                              )}
                              placeholder={
                                (field as { placeholder?: string | null }).placeholder ||
                                undefined
                              }
                              className="spark-input w-full text-sm md:text-base min-h-[6rem]"
                            />
                          ) : (
                            <input
                              type="text"
                              value={editedValues[fieldId] ?? ""}
                              onChange={(e) =>
                                setEditedValues((prev) => ({
                                  ...prev,
                                  [fieldId]: e.target.value,
                                }))
                              }
                              placeholder={
                                (field as { placeholder?: string | null }).placeholder ||
                                undefined
                              }
                              className="spark-input w-full text-sm md:text-base"
                            />
                          )
                        ) : (
                          <p
                            className="text-sm md:text-base leading-relaxed font-medium whitespace-pre-wrap"
                            style={{ color: "var(--recap-text, #14160f)" }}
                          >
                            {field.value || "—"}
                          </p>
                        )}
                      </div>
                    );
                  })}
                        </div>
                      )}
                    </>
                  );
                })()}
              </KpiCardContainer>
              );
            })}
          </div>
          </RecapDetailPanel>

          <RecapDetailPanel active={detailTab === "photos"}>
          {/* Photos gallery */}
          <div ref={evidenceRef} className="spark-card p-6 scroll-mt-24">
            {showPhotoPrompt && !isClient && (
              <div
                className="mb-6 rounded-2xl p-4 flex items-start gap-3"
                style={{
                  border: "1px solid rgba(255,196,0,0.4)",
                  background: "rgba(255,196,0,0.10)",
                }}
              >
                <div
                  className="p-2 rounded-lg shrink-0"
                  style={{ background: "rgba(255,196,0,0.18)" }}
                >
                  <ImageIcon className="h-5 w-5" style={{ color: "var(--spark-gold)" }} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm">
                    No photos came through from the PDF
                  </p>
                  <p className="text-xs mt-0.5" style={muted}>
                    The imported Connecteam PDF didn&apos;t include usable event
                    photos. Upload them before approving using the{" "}
                    <b>Upload</b> button on the right.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPhotoPromptDismissed(true)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold transition shrink-0"
                  style={ghostBtn}
                >
                  Dismiss
                </button>
              </div>
            )}
            {(() => {
              const recapPhotoItems = flatImages.map((f, idx) => {
                const fileId = f.id ? String(f.id) : null;
                const photoWallId = normalizePhotoWallFileId(fileId);
                return {
                  key: fileId ?? `img-${idx}`,
                  fileId,
                  photoWallId,
                  url: displaySrc(f),
                  fallbackUrl: rawSrc(f),
                  category: f.fileRecapCategory?.name ?? null,
                  label: f.fileRecapCategory?.name || f.name || "Field photo",
                };
              });
              const photoItemByKey = new Map(
                recapPhotoItems.map((item) => [item.key, item]),
              );
              const selectedRecapPhotos = selectedPhotoKeys
                .map((k) => photoItemByKey.get(k))
                .filter((item): item is NonNullable<typeof item> => Boolean(item));
              const selectedPhotoKeySet = new Set(
                selectedRecapPhotos.map((p) => p.key),
              );
              const selectedAlbumFileIds = selectedRecapPhotos
                .map((p) => p.photoWallId)
                .filter((id): id is string => Boolean(id));
              const recapBrandName =
                tenantDisplayName(authTenantMeta?.requestUrlName, authTenantSlug) ||
                "Brand Partner";
              const recapCollageTitle =
                recap.name ||
                recap.eventRetailer ||
                recap.retailer?.name ||
                recap.eventVenue ||
                "Field Activation";
              const formattedDate = formatDate(
                recap.event?.date ?? recap.eventDate ?? null,
              );
              const recapCollageSubtitle =
                [
                  place || null,
                  formattedDate && formattedDate !== "—" && formattedDate !== "-"
                    ? formattedDate
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || undefined;
              const recapCollageKpis = buildCustomRecapCollageKpis({
                sampled: recap.consumersSampled ?? recap.totalEngagements,
                sold: recap.soldUnits,
                peopleEngaged: recap.peopleEngaged,
                recapType: recap.recapType,
                templateName: recap.customRecapTemplate?.name ?? null,
              });
              const resolvedTenantId = String(
                recap.event?.tenant?.id ??
                  recap.customRecapTemplate?.tenant?.id ??
                  tenantId ??
                  "",
              );
              const defaultRecapAlbumTitle = recapBrandName
                ? `${recapBrandName} · Curated Photo Album`
                : "Curated Field Photo Album";
              const canCollageSelected =
                selectedRecapPhotos.length >= 2 && selectedRecapPhotos.length <= 4;

              const exportRecapCollage = (
                photosForCollage: ReadonlyArray<(typeof recapPhotoItems)[number]>,
                mode: "copy" | "download",
                aspectOverride?: PhotoCollageAspect,
              ) => {
                if (renderingCollage || photosForCollage.length < 2) return;
                const spec: PhotoCollageCardSpec = {
                  kind: "photo-collage",
                  brandName: recapBrandName,
                  brandLogoUrl: authTenantMeta?.logo ?? null,
                  brandLogoCandidates: tenantLogoCandidates({
                    requestUrlName: authTenantMeta?.requestUrlName,
                    tenantSlug: authTenantSlug,
                    image: authTenantMeta?.logo,
                  }),
                  title: recapCollageTitle,
                  subtitle: recapCollageSubtitle,
                  photos: photosForCollage.slice(0, 4).map((item) => ({
                    url: item.url,
                    fallbackUrl: item.fallbackUrl,
                    caption: item.category || null,
                  })),
                  kpis: recapCollageKpis.length > 0 ? recapCollageKpis : undefined,
                  aspect: aspectOverride ?? collageAspect,
                };
                setRenderingCollage(true);
                const task =
                  mode === "download"
                    ? downloadBrandedCard(spec)
                    : copyOrDownloadBrandedCard(spec);
                void task
                  .then((res) => {
                    showAlert(
                      res.outcome === "copied"
                        ? "2×2 highlight collage copied to clipboard."
                        : "Downloaded 2×2 highlight collage PNG.",
                      "success",
                    );
                  })
                  .catch(() => {
                    showAlert("Could not generate highlight collage PNG.", "error");
                  })
                  .finally(() => {
                    setRenderingCollage(false);
                  });
              };

              const openRecapAlbumComposer = () => {
                if (selectedAlbumFileIds.length === 0 || !resolvedTenantId) return;
                setAlbumTitle(defaultRecapAlbumTitle);
                setAlbumComposerOpen(true);
              };

              const submitRecapAlbumShare = () => {
                if (
                  sharingAlbum ||
                  selectedAlbumFileIds.length === 0 ||
                  !resolvedTenantId
                ) {
                  return;
                }
                const cleanedTitle = (
                  albumTitle.trim() || defaultRecapAlbumTitle
                ).slice(0, 140);
                const cleanedNote = albumNote.trim().slice(0, 500);
                commitAlbumShare({
                  variables: {
                    tenantId: resolvedTenantId,
                    title: cleanedTitle,
                    photoIds: selectedAlbumFileIds,
                    note: cleanedNote,
                  },
                  onCompleted: (res) => {
                    const out = res.createPhotoAlbumShareLink;
                    if (!out?.ok || !out.token) {
                      showAlert(
                        out?.message || "Could not create photo album share link.",
                        "error",
                      );
                      return;
                    }
                    setAlbumComposerOpen(false);
                    setAlbumNote("");
                    const url = photoAlbumPublicUrl(out.token);
                    void navigator.clipboard
                      ?.writeText(url)
                      .then(() => {
                        showAlert(
                          `Curated photo album link copied (${out.photoCount} photo${out.photoCount === 1 ? "" : "s"}).`,
                          "success",
                        );
                      })
                      .catch(() => {
                        showAlert(`Curated photo album ready: ${url}`, "success");
                      });
                  },
                  onError: () =>
                    showAlert("Could not create photo album share link.", "error"),
                });
              };

              const totalPhotosCount = flatImages.length;
              const totalVideosCount = flatVideos.length;
              const totalDocsCount = categories.reduce(
                (sum, category) =>
                  sum +
                  category.files.filter(
                    (f) => !isImageFile(f) && !isVideoFile(f),
                  ).length,
                0,
              );
              const photoHeaderSummary = [
                totalPhotosCount > 0
                  ? `${totalPhotosCount} photo${totalPhotosCount === 1 ? "" : "s"}`
                  : null,
                totalVideosCount > 0
                  ? `${totalVideosCount} video${totalVideosCount === 1 ? "" : "s"}`
                  : null,
                totalDocsCount > 0
                  ? `${totalDocsCount} document${totalDocsCount === 1 ? "" : "s"}`
                  : null,
                categories.length > 1
                  ? `${categories.length} sections`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <>
                  <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
                    <div className="flex items-center gap-3">
                      <div
                        className="p-2 rounded-lg"
                        style={{ background: "rgba(var(--spark-accent-rgb),0.10)" }}
                      >
                        <ImageIcon className="h-5 w-5" style={lime} />
                      </div>
                      <div>
                        <h2 className="display text-xl font-bold">
                          Photos
                        </h2>
                        <p className="text-xs mt-0.5 tab-num" style={muted}>
                          {photoHeaderSummary || "No photos yet"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap" data-no-print="">
                      {recapPhotoItems.length >= 2 ? (
                        <button
                          type="button"
                          data-testid="recap-copy-highlight-collage-btn"
                          disabled={renderingCollage}
                          onClick={() =>
                            exportRecapCollage(
                              recapPhotoItems.slice(0, 4),
                              "copy",
                              "landscape",
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-85 disabled:opacity-50 cursor-pointer"
                          style={{
                            background: "var(--recap-surface, #ffffff)",
                            color: "var(--recap-text, #14160f)",
                            border: "1px solid var(--recap-border, #e2e4d8)",
                          }}
                          title="Copy a 2×2 co-branded highlight collage PNG using the first 4 recap photos and KPIs"
                        >
                          <LayoutGrid size={13.5} strokeWidth={1.9} aria-hidden />
                          <span>
                            {renderingCollage ? "Rendering…" : "Copy 2×2 Highlight Card"}
                          </span>
                        </button>
                      ) : null}
                      {recapPhotoItems.length >= 1 ? (
                        <button
                          type="button"
                          data-testid="recap-select-photos-toggle"
                          aria-pressed={photoSelectMode}
                          onClick={() => {
                            setPhotoSelectMode((prev) => {
                              if (prev) {
                                setSelectedPhotoKeys([]);
                                setAlbumComposerOpen(false);
                              }
                              return !prev;
                            });
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                          style={
                            photoSelectMode
                              ? {
                                  background: "var(--recap-text, #14160f)",
                                  color: "#f6f6f2",
                                  border: "1px solid var(--recap-text, #14160f)",
                                }
                              : {
                                  background: "var(--recap-surface, #ffffff)",
                                  color: "var(--recap-text, #14160f)",
                                  border: "1px solid var(--recap-border, #e2e4d8)",
                                }
                          }
                        >
                          <CheckSquare size={13.5} strokeWidth={1.9} aria-hidden />
                          <span>
                            {photoSelectMode ? "Done selecting" : "Select photos"}
                          </span>
                        </button>
                      ) : null}
                      {recap.uuid && !isClient && (
                        <>
                          {/* Pick the section a new upload lands in, so receipts go
                              straight into the right tenant section. */}
                          <select
                            value={uploadCategory}
                            onChange={(e) => setUploadCategory(e.target.value)}
                            title="Section for new uploads"
                            className="spark-input text-sm rounded-full"
                          >
                            {fileCategoryOptions.map((opt) => (
                              <option key={opt.id} value={opt.name}>
                                {opt.name}
                              </option>
                            ))}
                            <option value="">Uncategorized</option>
                          </select>
                          <Suspense fallback={null}>
                            <RecapUploader
                              recapUuid={recap.uuid}
                              category={
                                isReceiptLikeCategory(uploadCategory)
                                  ? "receipt"
                                  : "photo"
                              }
                              onUploaded={handlePhotoUploaded}
                            />
                          </Suspense>
                        </>
                      )}
                    </div>
                  </div>

                  {photoSelectMode || selectedRecapPhotos.length > 0 ? (
                    <div
                      data-testid="recap-photo-curation-bar"
                      data-no-print=""
                      className="mb-4 rounded-xl p-3 space-y-2.5 text-xs"
                      style={{
                        background: "#f7f6f0",
                        border: "1px solid var(--recap-border, #e2e4d8)",
                        color: "var(--recap-text, #14160f)",
                      }}
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="mono text-[11px] font-semibold px-2 py-0.5 rounded-full tab-num"
                            style={{
                              background: "#ffffff",
                              border: "1px solid var(--recap-border, #e2e4d8)",
                              color: "var(--recap-text, #14160f)",
                            }}
                          >
                            {selectedRecapPhotos.length} selected
                          </span>
                          {recapPhotoItems.length >= 2 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedPhotoKeys(
                                  recapPhotoItems.slice(0, 4).map((p) => p.key),
                                )
                              }
                              className="underline text-[11px] font-medium cursor-pointer bg-transparent border-0"
                              style={{ color: "var(--recap-muted, #5c6154)" }}
                            >
                              Select first {Math.min(4, recapPhotoItems.length)}
                            </button>
                          ) : null}
                          {selectedRecapPhotos.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPhotoKeys([]);
                                setAlbumComposerOpen(false);
                              }}
                              className="underline text-[11px] font-medium cursor-pointer bg-transparent border-0"
                              style={{ color: "var(--recap-muted, #5c6154)" }}
                            >
                              Clear
                            </button>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          <div
                            className="inline-flex items-center gap-1 rounded-lg p-0.5"
                            style={{
                              background: "#ffffff",
                              border: "1px solid var(--recap-border, #e2e4d8)",
                            }}
                          >
                            <button
                              type="button"
                              data-testid="recap-selected-collage-btn"
                              disabled={renderingCollage || !canCollageSelected}
                              onClick={() =>
                                exportRecapCollage(selectedRecapPhotos, "copy")
                              }
                              title={
                                canCollageSelected
                                  ? "Copy 2×2 collage PNG for selected photos"
                                  : "Select 2–4 photos to generate a 2×2 collage PNG"
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold cursor-pointer disabled:opacity-45"
                              style={{ color: "var(--recap-text, #14160f)" }}
                            >
                              <LayoutGrid size={13} strokeWidth={1.9} aria-hidden />
                              <span>
                                {renderingCollage ? "Rendering…" : "2×2 Collage PNG"}
                              </span>
                            </button>
                            <div
                              role="group"
                              aria-label="Collage aspect ratio"
                              data-testid="recap-collage-aspect-toggle"
                              className="inline-flex items-center rounded-md p-0.5"
                              style={{ background: "#f2f1ea" }}
                            >
                              <button
                                type="button"
                                aria-pressed={collageAspect === "landscape"}
                                onClick={() => setCollageAspect("landscape")}
                                className="px-1.5 py-0.5 rounded text-[11px] font-semibold cursor-pointer"
                                style={
                                  collageAspect === "landscape"
                                    ? {
                                        background: "var(--recap-text, #14160f)",
                                        color: "#f6f6f2",
                                      }
                                    : { color: "var(--recap-muted, #5c6154)" }
                                }
                              >
                                4:3
                              </button>
                              <button
                                type="button"
                                aria-pressed={collageAspect === "square"}
                                onClick={() => setCollageAspect("square")}
                                className="px-1.5 py-0.5 rounded text-[11px] font-semibold cursor-pointer"
                                style={
                                  collageAspect === "square"
                                    ? {
                                        background: "var(--recap-text, #14160f)",
                                        color: "#f6f6f2",
                                      }
                                    : { color: "var(--recap-muted, #5c6154)" }
                                }
                              >
                                1:1
                              </button>
                            </div>
                            {canCollageSelected ? (
                              <button
                                type="button"
                                disabled={renderingCollage}
                                onClick={() =>
                                  exportRecapCollage(selectedRecapPhotos, "download")
                                }
                                title="Download 2×2 collage PNG"
                                aria-label="Download 2×2 collage PNG"
                                className="p-1 rounded-md inline-flex items-center justify-center cursor-pointer disabled:opacity-45"
                                style={{ color: "var(--recap-muted, #5c6154)" }}
                              >
                                <Download size={13} strokeWidth={1.9} aria-hidden />
                              </button>
                            ) : null}
                          </div>

                          <button
                            type="button"
                            data-testid="recap-share-album-btn"
                            disabled={
                              sharingAlbum ||
                              selectedAlbumFileIds.length === 0 ||
                              !resolvedTenantId
                            }
                            aria-expanded={albumComposerOpen}
                            onClick={() =>
                              albumComposerOpen
                                ? setAlbumComposerOpen(false)
                                : openRecapAlbumComposer()
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer disabled:opacity-45 transition hover:opacity-85"
                            style={{
                              background: "var(--recap-text, #14160f)",
                              color: "#f6f6f2",
                              border: "1px solid var(--recap-text, #14160f)",
                            }}
                          >
                            <Link2 size={13} strokeWidth={1.9} aria-hidden />
                            <span>{sharingAlbum ? "Sharing…" : "Share album"}</span>
                          </button>
                        </div>
                      </div>

                      {albumComposerOpen ? (
                        <div
                          ref={albumComposerRef}
                          data-testid="share-album-composer"
                          role="dialog"
                          aria-label="Share curated photo album"
                          className="rounded-xl p-3.5 space-y-2.5"
                          style={{
                            background: "#ffffff",
                            border: "1px solid var(--recap-border, #e2e4d8)",
                            color: "var(--recap-text, #14160f)",
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Link2 size={13.5} strokeWidth={2} aria-hidden />
                              <span className="font-semibold">
                                Share Curated Album
                              </span>
                              <span
                                className="mono text-[10.5px] px-1.5 py-0.5 rounded-full tab-num"
                                style={{
                                  background: "#f2f1ea",
                                  color: "var(--recap-muted, #5c6154)",
                                }}
                              >
                                {selectedAlbumFileIds.length}{" "}
                                {selectedAlbumFileIds.length === 1
                                  ? "photo"
                                  : "photos"}
                              </span>
                            </div>
                            <button
                              type="button"
                              aria-label="Close album composer"
                              onClick={() => setAlbumComposerOpen(false)}
                              className="p-1 rounded-md bg-transparent border-0 cursor-pointer"
                              style={{ color: "var(--recap-muted, #5c6154)" }}
                            >
                              <XIcon size={13.5} />
                            </button>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            <label className="block space-y-1">
                              <span
                                className="block font-medium"
                                style={{ color: "var(--recap-muted, #5c6154)" }}
                              >
                                Album title
                              </span>
                              <input
                                type="text"
                                maxLength={140}
                                value={albumTitle}
                                onChange={(e) => setAlbumTitle(e.target.value)}
                                placeholder={defaultRecapAlbumTitle}
                                className="w-full px-2.5 py-1.5 rounded-lg text-xs"
                                style={{
                                  background: "#faf9f5",
                                  border: "1px solid var(--recap-border, #e2e4d8)",
                                  color: "var(--recap-text, #14160f)",
                                }}
                              />
                            </label>
                            <label className="block space-y-1">
                              <span
                                className="block font-medium"
                                style={{ color: "var(--recap-muted, #5c6154)" }}
                              >
                                Intro note for buyer / broker (optional)
                              </span>
                              <textarea
                                rows={2}
                                maxLength={500}
                                value={albumNote}
                                onChange={(e) => setAlbumNote(e.target.value)}
                                placeholder="Highlights from this month's top-performing doors…"
                                className="w-full px-2.5 py-1.5 rounded-lg text-xs resize-none"
                                style={{
                                  background: "#faf9f5",
                                  border: "1px solid var(--recap-border, #e2e4d8)",
                                  color: "var(--recap-text, #14160f)",
                                }}
                              />
                            </label>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="text-[11px] tab-num"
                              style={{ color: "var(--recap-muted, #5c6154)" }}
                            >
                              {albumNote.length}/500 chars
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setAlbumComposerOpen(false)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                                style={{
                                  background: "#ffffff",
                                  color: "var(--recap-text, #14160f)",
                                  border: "1px solid var(--recap-border, #e2e4d8)",
                                }}
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={sharingAlbum || !albumTitle.trim()}
                                onClick={submitRecapAlbumShare}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                                style={{
                                  background: "var(--recap-text, #14160f)",
                                  color: "#f6f6f2",
                                }}
                              >
                                {sharingAlbum ? "Creating link…" : "Create & copy link"}
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {categories.length > 0 ? (
                    <div className="flex flex-col gap-6">
                      {categories.map((category, categoryIdx) => {
                        const files = category.files;
                        const imageCount = files.filter(isImageFile).length;
                        const videoCount = files.filter(isVideoFile).length;
                        const pdfCount = files.filter(isPdfFile).length;
                        const otherDocCount =
                          files.length - imageCount - videoCount - pdfCount;
                        const sectionSummary = [
                          imageCount > 0
                            ? `${imageCount} photo${imageCount === 1 ? "" : "s"}`
                            : null,
                          videoCount > 0
                            ? `${videoCount} video${videoCount === 1 ? "" : "s"}`
                            : null,
                          pdfCount > 0
                            ? `${pdfCount} PDF${pdfCount === 1 ? "" : "s"}`
                            : null,
                          otherDocCount > 0
                            ? `${otherDocCount} document${otherDocCount === 1 ? "" : "s"}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ");

                        return (
                          <section
                            key={category.name}
                            className={
                              categoryIdx === 0
                                ? "space-y-3"
                                : "space-y-3 pt-5 border-t"
                            }
                            style={
                              categoryIdx === 0
                                ? undefined
                                : {
                                    borderColor:
                                      "var(--recap-border, var(--spark-border))",
                                  }
                            }
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <h3
                                className="text-sm font-semibold tracking-tight m-0"
                                style={{
                                  color: "var(--recap-text, var(--spark-text))",
                                }}
                              >
                                {category.name}
                                {sectionSummary ? (
                                  <span
                                    className="ml-2 text-xs font-normal tab-num"
                                    style={muted}
                                  >
                                    · {sectionSummary}
                                  </span>
                                ) : null}
                              </h3>
                            </div>

                            <div
                              className="grid gap-3"
                              style={{
                                gridTemplateColumns: isClient
                                  ? "repeat(auto-fill, minmax(220px, 1fr))"
                                  : "repeat(auto-fill, minmax(180px, 1fr))",
                                maxHeight: files.length > 20 ? "520px" : undefined,
                                overflowY: files.length > 20 ? "auto" : undefined,
                              }}
                            >
                              {files.map((file, fileIdx) => {
                                const isImage = isImageFile(file);
                                const isVideo = isVideoFile(file);
                                const isPdf = isPdfFile(file);
                                const playable = isVideo ? videoSrc(file) : "";
                                const tileKey = String(file.id);
                                const photoWallId = normalizePhotoWallFileId(file.id);
                                const fileLabel = file.name || category.name || "Field photo";
                                const isSelected = selectedPhotoKeySet.has(tileKey);
                                const isPinned = Boolean(
                                  photoWallId && pinnedFileIds.has(photoWallId),
                                );
                                const isPinning = Boolean(
                                  photoWallId && pinningFileIds.has(photoWallId),
                                );
                                const isMoveMenuOpen = moveMenuFileId === file.id;
                                const isMovingThisFile =
                                  isRecategorizingFile && movingFileId === file.id;
                                const currentSectionName =
                                  file.fileRecapCategory?.name ?? category.name;
                                const showEditFilename =
                                  (isEditingValues && !isClient) ||
                                  (!isImage && !isVideo);

                                return (
                                  <div
                                    key={file.id}
                                    title={file.name || undefined}
                                    className="group group/tile flex flex-col gap-1.5 rounded-lg cursor-pointer"
                                    style={
                                      isSelected
                                        ? {
                                            boxShadow:
                                              "0 0 0 2px var(--recap-text, #14160f)",
                                          }
                                        : undefined
                                    }
                                    onClick={() => {
                                      if (photoSelectMode && isImage) {
                                        toggleSelectedPhotoKey(tileKey);
                                        return;
                                      }
                                      if (isVideo) {
                                        openVideo(file);
                                        return;
                                      }
                                      if (isImage) {
                                        const idx = flatImages.findIndex(
                                          (img) => img.id === file.id,
                                        );
                                        if (idx >= 0) setPreviewIndex(idx);
                                      } else {
                                        window.open(
                                          recapFileUrl(file.url || "") || "#",
                                          "_blank",
                                          "noopener,noreferrer",
                                        );
                                      }
                                    }}
                                  >
                                    <div className="relative aspect-[4/3] w-full">
                                      {isImage ? (
                                        <button
                                          type="button"
                                          data-testid="recap-photo-select-btn"
                                          aria-pressed={isSelected}
                                          aria-label={
                                            isSelected
                                              ? `Deselect photo ${fileLabel}`
                                              : `Select photo ${fileLabel}`
                                          }
                                          onClick={(event) => {
                                            event.preventDefault();
                                            event.stopPropagation();
                                            toggleSelectedPhotoKey(tileKey);
                                          }}
                                          className={`absolute left-1.5 top-1.5 z-20 flex h-6 w-6 items-center justify-center rounded-md transition cursor-pointer ${
                                            isSelected || photoSelectMode
                                              ? "opacity-100"
                                              : "opacity-0 group-hover/tile:opacity-100 group-focus-within/tile:opacity-100 focus:opacity-100"
                                          }`}
                                          style={{
                                            background: isSelected
                                              ? "var(--recap-text, #14160f)"
                                              : "rgba(255, 255, 255, 0.94)",
                                            color: isSelected
                                              ? "#f6f6f2"
                                              : "var(--recap-text, #14160f)",
                                            border: "1px solid rgba(20, 22, 15, 0.24)",
                                          }}
                                        >
                                          {isSelected ? (
                                            <Check
                                              size={13}
                                              strokeWidth={2.5}
                                              aria-hidden
                                            />
                                          ) : (
                                            <span
                                              aria-hidden
                                              className="w-3 h-3 rounded-[3px]"
                                              style={{
                                                border:
                                                  "1.5px solid rgba(20, 22, 15, 0.5)",
                                              }}
                                            />
                                          )}
                                        </button>
                                      ) : null}

                                      <div
                                        className="absolute right-1.5 top-1.5 z-20 flex items-center gap-1"
                                        data-no-print=""
                                      >
                                        {isImage && photoWallId ? (
                                          <LikeBurst
                                            active={isPinned}
                                            className="rounded-full"
                                          >
                                            <button
                                              type="button"
                                              data-testid="recap-photo-pin-btn"
                                              disabled={isPinning}
                                              aria-pressed={isPinned}
                                              aria-label={
                                                isPinned
                                                  ? `Unpin ${fileLabel} from Buyer Pitch Deck`
                                                  : `Pin ${fileLabel} for Buyer Pitch Deck`
                                              }
                                              title={
                                                isPinned
                                                  ? "Pinned for Buyer Deck (click to unpin)"
                                                  : "Pin for Buyer Deck"
                                              }
                                              onClick={(event) => {
                                                event.preventDefault();
                                                event.stopPropagation();
                                                handleTogglePinFile(photoWallId);
                                              }}
                                              className={`flex h-7 w-7 items-center justify-center rounded-full shadow transition cursor-pointer disabled:opacity-60 ${
                                                isPinned
                                                  ? "opacity-100"
                                                  : "opacity-0 group-hover/tile:opacity-100 group-focus-within/tile:opacity-100 focus:opacity-100"
                                              }`}
                                              style={
                                                isPinned
                                                  ? {
                                                      background: "var(--spark-lime)",
                                                      color:
                                                        "var(--spark-on-accent)",
                                                      border:
                                                        "1px solid var(--spark-lime)",
                                                    }
                                                  : {
                                                      background:
                                                        "rgba(15, 19, 16, 0.78)",
                                                      color: "#f6f6f2",
                                                      border:
                                                        "1px solid rgba(255, 255, 255, 0.24)",
                                                    }
                                              }
                                            >
                                              <Pin
                                                size={12.5}
                                                strokeWidth={2.1}
                                                aria-hidden
                                              />
                                            </button>
                                          </LikeBurst>
                                        ) : null}

                                        {!isClient && (
                                          <div
                                            className="relative"
                                            ref={
                                              isMoveMenuOpen
                                                ? moveMenuRef
                                                : undefined
                                            }
                                          >
                                            <button
                                              type="button"
                                              data-testid="recap-move-photo-btn"
                                              aria-label="Move photo to another section"
                                              aria-haspopup="menu"
                                              aria-expanded={isMoveMenuOpen}
                                              disabled={isMovingThisFile}
                                              title="Move photo to another section"
                                              onClick={(event) => {
                                                event.preventDefault();
                                                event.stopPropagation();
                                                setMoveMenuFileId((prev) =>
                                                  prev === file.id
                                                    ? null
                                                    : file.id,
                                                );
                                              }}
                                              className={`flex h-7 w-7 items-center justify-center rounded-full shadow transition cursor-pointer disabled:opacity-60 ${
                                                isMoveMenuOpen
                                                  ? "opacity-100"
                                                  : "opacity-0 group-hover/tile:opacity-100 group-focus-within/tile:opacity-100 focus:opacity-100"
                                              }`}
                                              style={{
                                                background:
                                                  "rgba(15, 19, 16, 0.82)",
                                                color: "#f6f6f2",
                                                border:
                                                  "1px solid rgba(255, 255, 255, 0.24)",
                                              }}
                                            >
                                              {isMovingThisFile ? (
                                                <span className="text-[11px]">
                                                  …
                                                </span>
                                              ) : (
                                                <FolderInput
                                                  className="h-3.5 w-3.5"
                                                  aria-hidden
                                                />
                                              )}
                                            </button>

                                            {isMoveMenuOpen ? (
                                              <div
                                                role="menu"
                                                aria-label="Move photo to section"
                                                data-testid="recap-move-photo-menu"
                                                onClick={(event) =>
                                                  event.stopPropagation()
                                                }
                                                className="absolute right-0 top-8 z-30 w-52 rounded-xl p-1.5 text-left"
                                                style={{
                                                  background: "#ffffff",
                                                  color:
                                                    "var(--recap-text, #14160f)",
                                                  border:
                                                    "1px solid var(--recap-border, #e2e4d8)",
                                                  boxShadow:
                                                    "0 12px 30px -10px rgba(20, 22, 15, 0.28)",
                                                }}
                                              >
                                                <div
                                                  className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider"
                                                  style={{
                                                    color:
                                                      "var(--recap-muted, #5c6154)",
                                                  }}
                                                >
                                                  Move to section
                                                </div>
                                                <div className="flex flex-col gap-0.5 max-h-56 overflow-y-auto">
                                                  {recategorizeSectionOptions.map(
                                                    (sectionName) => {
                                                      const isCurrent =
                                                        sectionName.toLowerCase() ===
                                                        currentSectionName
                                                          .trim()
                                                          .toLowerCase();
                                                      return (
                                                        <button
                                                          key={sectionName}
                                                          type="button"
                                                          role="menuitem"
                                                          disabled={
                                                            isCurrent ||
                                                            isMovingThisFile
                                                          }
                                                          onClick={(event) => {
                                                            event.stopPropagation();
                                                            if (isCurrent) return;
                                                            handleRecategorizeFile(
                                                              file.id,
                                                              sectionName,
                                                            );
                                                          }}
                                                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-left transition cursor-pointer disabled:cursor-default"
                                                          style={
                                                            isCurrent
                                                              ? {
                                                                  background:
                                                                    "#f2f1ea",
                                                                  color:
                                                                    "var(--recap-muted, #5c6154)",
                                                                }
                                                              : {
                                                                  background:
                                                                    "transparent",
                                                                  color:
                                                                    "var(--recap-text, #14160f)",
                                                                }
                                                          }
                                                        >
                                                          <span className="truncate">
                                                            {sectionName}
                                                          </span>
                                                          {isCurrent ? (
                                                            <span className="inline-flex items-center gap-1 shrink-0 text-[11px] font-semibold">
                                                              <Check
                                                                size={11}
                                                                strokeWidth={2.4}
                                                                aria-hidden
                                                              />
                                                              <span>Current</span>
                                                            </span>
                                                          ) : null}
                                                        </button>
                                                      );
                                                    },
                                                  )}
                                                </div>
                                              </div>
                                            ) : null}
                                          </div>
                                        )}

                                        {/* Per-file delete (admin). Hard-removes
                                            this file from the recap's Evidences
                                            gallery — for pulling a misfiled image
                                            (e.g. a receipt that landed under the
                                            wrong category). stopPropagation so the
                                            click doesn't also open the preview /
                                            a new tab. */}
                                        {!isClient && (
                                          <button
                                            type="button"
                                            onClick={(event) => {
                                              event.stopPropagation();
                                              handleDeleteFile(file.id, file.name);
                                            }}
                                            disabled={
                                              isDeletingFile &&
                                              deletingFileId === file.id
                                            }
                                            title="Remove this file from the recap"
                                            aria-label="Remove this file from the recap"
                                            className="flex h-7 w-7 items-center justify-center rounded-full opacity-0 shadow transition focus:opacity-100 group-hover/tile:opacity-100 group-focus-within/tile:opacity-100 disabled:opacity-60 cursor-pointer"
                                            style={{
                                              background:
                                                "rgba(var(--spark-bg-rgb),0.85)",
                                              color: "var(--spark-orange)",
                                              border:
                                                "1px solid rgba(239,90,42,0.5)",
                                            }}
                                          >
                                            {isDeletingFile &&
                                            deletingFileId === file.id ? (
                                              <span className="text-[11px]">…</span>
                                            ) : (
                                              <Trash2 className="h-3.5 w-3.5" />
                                            )}
                                          </button>
                                        )}
                                      </div>

                                      <div
                                        className="relative h-full w-full overflow-hidden rounded-lg"
                                        style={{
                                          background: "rgba(20, 22, 15, 0.04)",
                                        }}
                                      >
                                        {isVideo ? (
                                          <RecapVideoThumb src={playable} />
                                        ) : isImage ? (
                                          <RecapPhotoImg
                                            displayUrl={displaySrc(file)}
                                            rawUrl={rawSrc(file)}
                                            width={400}
                                            eager={fileIdx < 12}
                                            alt={`${category.name}${previewStoreLabel ? ` · ${previewStoreLabel}` : ""}`}
                                            className="h-full w-full"
                                            imgClassName="transition-transform duration-200 group-hover:scale-[1.02]"
                                          />
                                        ) : (
                                          <div
                                            className="flex h-full w-full flex-col items-center justify-center gap-1"
                                            style={faint}
                                          >
                                            <FileText className="h-8 w-8" />
                                            <span className="text-[11px] font-semibold uppercase tracking-wider">
                                              {isPdf
                                                ? "PDF"
                                                : (
                                                    file.fileType?.name || "DOC"
                                                  ).toUpperCase()}
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                    {showEditFilename ? (
                                      <span
                                        className="truncate px-0.5 text-[11px] font-medium leading-tight"
                                        style={muted}
                                        title={file.name || ""}
                                      >
                                        {file.name || "Unnamed File"}
                                      </span>
                                    ) : null}
                                  </div>
                                );
                              })}
                            </div>
                          </section>
                        );
                      })}
                    </div>
                  ) : (
                    <div
                      className="flex flex-col items-center justify-center p-16 rounded-2xl"
                      style={{
                        border: "1px dashed var(--spark-border)",
                        background: "rgba(20, 22, 15, 0.02)",
                      }}
                    >
                      <ImageIcon className="h-14 w-14 mb-3" style={faint} />
                      <p className="font-semibold" style={muted}>
                        No files or evidences attached.
                      </p>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
          </RecapDetailPanel>

          <RecapDetailPanel active={isRecapBodyTab(detailTab)}>
          {!isClient && recap.clientSignoffStatus ? (
            <Suspense
              fallback={
                <div
                  className="spark-card min-h-[120px] p-5 spark-skeleton-bar"
                  aria-hidden="true"
                />
              }
            >
              <RecapClientSignoff
                existingStatus={recap.clientSignoffStatus}
                existingComment={recap.clientSignoffComment}
                existingAt={recap.clientSignoffAt}
                resolutionNote={recap.clientSignoffResolutionNote}
                resolvedAt={recap.clientSignoffResolvedAt}
                resolvedBy={recap.clientSignoffResolvedBy}
                readOnly
                canResolve={isAdmin}
                resolving={isResolvingFeedback}
                onResolve={(note, reopen) => {
                  commitResolveFeedback({
                    variables: {
                      input: {
                        customRecapId: recap.id,
                        resolutionNote: note,
                        reopen: Boolean(reopen),
                      },
                    },
                    onCompleted: (res) => {
                      if (res.resolveRecapClientFeedback?.success) {
                        showAlert(
                          reopen
                            ? "Client feedback reopened."
                            : "Marked client feedback resolved.",
                          "success",
                        );
                        onRefresh();
                      } else {
                        showAlert(
                          res.resolveRecapClientFeedback?.message ??
                            "Couldn't update feedback resolution.",
                          "error",
                        );
                      }
                    },
                    onError: (err) => showAlert(err.message, "error"),
                  });
                }}
                onSubmit={() => {}}
              />
            </Suspense>
          ) : null}
          {isClient && (
            <Suspense
              fallback={
                <div
                  className="spark-card min-h-[120px] p-5 spark-skeleton-bar"
                  aria-hidden="true"
                />
              }
            >
              <RecapClientSignoff
                existingStatus={recap.clientSignoffStatus}
                existingComment={recap.clientSignoffComment}
                existingAt={recap.clientSignoffAt}
                resolutionNote={recap.clientSignoffResolutionNote}
                resolvedAt={recap.clientSignoffResolvedAt}
                resolvedBy={recap.clientSignoffResolvedBy}
                busy={isSigningOff}
                approved={recap.approved}
                onApprove={() => handleApprove(false)}
                approving={isApproving || approvePhase !== "idle"}
                onSubmit={(status, comment) => {
                  commitSignoff({
                    variables: {
                      input: {
                        customRecapId: recap.id,
                        status,
                        comment,
                      },
                    },
                    onCompleted: (res) => {
                      if (res.submitRecapClientSignoff?.success) {
                        showAlert(
                          status === "has_feedback"
                            ? "Feedback sent to the Ignite team."
                            : "Marked as looking great!",
                          "success",
                        );
                        onRefresh();
                      } else {
                        showAlert(
                          res.submitRecapClientSignoff?.message ?? "Couldn't save sign-off.",
                          "error",
                        );
                      }
                    },
                    onError: (err) => showAlert(err.message, "error"),
                  });
                }}
              />
            </Suspense>
          )}
          </RecapDetailPanel>
          </div>
          </RecapDocument>
      </div>

      {!isEditingValues && !isClient && (
        <RecapStickyOpsBar
          onApprove={
            !recap.approved && !recap.archivedAt
              ? () => handleApprove(Boolean(queueInfo?.nextUnapproved))
              : null
          }
          onDecline={
            !recap.approved && !recap.archivedAt
              ? () => setDeclineModalOpen(true)
              : null
          }
          onEdit={enterEditMode}
          queueNav={
            queueInfo
              ? {
                  index: queueInfo.index,
                  total: queueInfo.total,
                  prevHref: queueInfo.prev?.href ?? null,
                  nextHref: queueInfo.next?.href ?? null,
                  pending: queueNavPending,
                  onNavigate: goToQueueRecap,
                  onApproveNext:
                    !recap.approved && !recap.archivedAt
                      ? () => handleApprove(Boolean(queueInfo.nextUnapproved))
                      : null,
                  onDecline:
                    !recap.approved && !recap.archivedAt
                      ? () => setDeclineModalOpen(true)
                      : null,
                }
              : null
          }
          actions={[
            ...(!recap.approved && !recap.archivedAt && queueInfo?.nextUnapproved
              ? [
                  {
                    key: "approve-next",
                    label: "Approve & next →",
                    onClick: () => handleApprove(true),
                    disabled: isApproving,
                    title:
                      "Approve recap and advance to the next unapproved recap in the queue (a)",
                    phoneOnly: true,
                  },
                ]
              : []),
            { key: "share", label: "Share", onClick: openShare },
            ...(!recap.approved && !recap.archivedAt
              ? [
                  {
                    key: "send-back",
                    label: "Send back / Retake",
                    onClick: () => setDeclineModalOpen(true),
                    disabled: isDecliningCustom,
                    title:
                      "Send this recap back to the BA with a 1-tap photo/check-in retake link (d)",
                  },
                ]
              : []),
            {
              key: "edit",
              label: "Edit recap",
              onClick: enterEditMode,
              title:
                "Correct metrics, field values, sampled products and title (e). Changes are logged in edit history.",
            },
            recap.archivedAt
              ? {
                  key: "unarchive",
                  label: isUnarchiving ? "Restoring…" : "Unarchive",
                  onClick: handleUnarchive,
                  disabled: isUnarchiving,
                  title: "Restore this recap to Needs review",
                }
              : {
                  key: "archive",
                  label: isArchiving ? "Archiving…" : "Archive",
                  onClick: handleArchive,
                  disabled: isArchiving,
                  title: "Park this recap (keep proof, hide from client)",
                },
            {
              key: "delete",
              label: isDeleting ? "Deleting…" : "Delete",
              onClick: handleDelete,
              disabled: isDeleting,
              title: "Delete this recap and free the event for a new one",
              tone: "danger",
            },
          ]}
        >
          {recap.approved ? (
            <span className="chip chip-lime">
              <StatusMorph value="Approved" />
            </span>
          ) : (
            <>
              <ActionMorphButton
                onClick={() => handleApprove(false)}
                disabled={isApproving || Boolean(recap.archivedAt)}
                phase={approvePhase}
                className="px-4 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap"
                style={
                  queueInfo?.nextUnapproved
                    ? {
                        background: "transparent",
                        color: "var(--spark-ok-ink)",
                        border: "1px solid var(--spark-ok-border, var(--spark-border))",
                        opacity: isApproving ? 0.5 : 1,
                      }
                    : { ...limeBtn, opacity: isApproving ? 0.5 : 1 }
                }
                title={
                  recap.archivedAt
                    ? "Unarchive before approving"
                    : queueInfo?.nextUnapproved
                      ? "Approve recap and email the requestor + mapped RMM"
                      : "Approve recap and email the requestor + mapped RMM (a)"
                }
                pendingLabel="Approving…"
                successLabel="Approved"
              >
                Approve recap
              </ActionMorphButton>
              {queueInfo?.nextUnapproved && !recap.archivedAt && (
                // Phones have room for one primary button; there this
                // action is the first item in the More menu instead.
                <span className="recap-sticky-ops-from-sm">
                  <ActionMorphButton
                    onClick={() => handleApprove(true)}
                    disabled={isApproving}
                    phase={approvePhase}
                    className="px-4 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap"
                    style={{ ...limeBtn, opacity: isApproving ? 0.5 : 1 }}
                    title="Approve recap and advance to the next unapproved recap in the queue (a)"
                    pendingLabel="Approving…"
                    successLabel="Approved →"
                  >
                    Approve & next →
                  </ActionMorphButton>
                </span>
              )}
            </>
          )}
        </RecapStickyOpsBar>
      )}

      {declineModalOpen && !isClient ? (
        <Suspense fallback={null}>
          <SparkOverlay
            onClose={() => {
              if (!isDecliningCustom) setDeclineModalOpen(false);
            }}
            size="md"
            label="Send recap back to ambassador"
          >
          <div className="space-y-4">
            <div>
              <p
                className="mono text-[11px] mb-1"
                style={{ letterSpacing: "0.16em", color: "var(--spark-orange)" }}
              >
                SEND BACK FOR RETAKE
              </p>
              <h2 className="text-lg font-bold">Request fixes from ambassador</h2>
              <p className="text-xs mt-1" style={{ color: "var(--spark-text-meta)" }}>
                Marks this recap unapproved and alerts the ambassador with your note and a direct check-in/retake link.
              </p>
            </div>
            <textarea
              rows={3}
              value={declineReasonDraft}
              onChange={(e) => setDeclineReasonDraft(e.target.value)}
              placeholder="Describe what needs updating (e.g., blurry endcap photo, confirm units sold)…"
              className="w-full rounded-xl px-3 py-2 text-sm resize-y"
              style={{
                background: "var(--spark-bg)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            />
            <div className="flex flex-col gap-2 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="checkbox checkbox-xs"
                  style={{ accentColor: "var(--spark-orange)" }}
                  checked={declineNotifyBa}
                  onChange={(e) => setDeclineNotifyBa(e.target.checked)}
                />
                <span>Notify ambassador via email &amp; SMS</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="checkbox checkbox-xs"
                  style={{ accentColor: "var(--spark-orange)" }}
                  checked={declineRequestRetake}
                  onChange={(e) => setDeclineRequestRetake(e.target.checked)}
                />
                <span>Include 1-tap photo / check-in retake link</span>
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={isDecliningCustom}
                onClick={() => setDeclineModalOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold"
                style={{
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text-secondary)",
                  background: "transparent",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDecliningCustom || !declineReasonDraft.trim()}
                onClick={handleDeclineRecap}
                className="px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-50"
                style={{
                  background: "var(--spark-orange)",
                  color: "#ffffff",
                }}
              >
                {isDecliningCustom ? "Sending…" : "Send back to BA"}
              </button>
            </div>
          </div>
          </SparkOverlay>
        </Suspense>
      ) : null}

      {currentPreview && (
        <Suspense fallback={null}>
          <ImagePreviewModal
            image={{
              name: currentPreview.name ?? "Field photo",
              file: currentPreviewSrc,
              rawFile: rawSrc(currentPreview),
              section: currentPreview.fileRecapCategory?.name ?? null,
              store: previewStoreLabel || null,
              date: previewDateLabel || null,
            }}
            images={flatImages.map((file) => ({
              name: file.name ?? "Field photo",
              file: displaySrc(file),
              rawFile: rawSrc(file),
              section: file.fileRecapCategory?.name ?? null,
              store: previewStoreLabel || null,
              date: previewDateLabel || null,
            }))}
            index={previewIndex ?? 0}
            onClose={closePreview}
            onIndex={setPreviewIndex}
          />
        </Suspense>
      )}
      {videoModal}

      {shareOpen && recap.shareToken && (
        <Suspense fallback={null}>
          <ShareRecapModal
            recapId={recap.id}
            kind="custom"
            shareToken={recap.shareToken}
            recapName={recap.name}
            onClose={() => setShareOpen(false)}
          />
        </Suspense>
      )}
      {(recap.metricEdits?.length ?? 0) > 0 && (historyOpen || historyMounted) && (
        <Suspense fallback={null}>
          <RecapEditHistorySheet
            open={historyOpen}
            onOpenChange={setHistoryOpen}
            edits={recap.metricEdits ?? []}
          />
        </Suspense>
      )}
      {confirmDeleteRecap ? (
        <Suspense fallback={null}>
          <SparkConfirm
            tone="danger"
            kicker="Delete recap"
            title="Delete this recap?"
            body="This permanently removes the recap and frees the event for a new submission. This cannot be undone."
            confirmLabel="Delete recap"
            onConfirm={executeDeleteRecap}
            onCancel={() => setConfirmDeleteRecap(false)}
          />
        </Suspense>
      ) : null}
      {pendingDeleteFile ? (
        <Suspense fallback={null}>
          <SparkConfirm
            tone="danger"
            kicker="Remove attachment"
            title={`Remove "${pendingDeleteFile.fileName || "this file"}"?`}
            body="It will no longer appear in the Evidences gallery. This cannot be undone."
            confirmLabel="Remove file"
            busy={deletingFileId !== null}
            onConfirm={executeDeleteFile}
            onCancel={() => setPendingDeleteFile(null)}
          />
        </Suspense>
      ) : null}
    </>
  );

  if (isClient) {
    const clientPhotoSections = categories
      .map((category) => ({
        name: category.name,
        files: category.files.filter(
          (file) => isImageFile(file) || isVideoFile(file),
        ),
      }))
      .filter((section) => section.files.length > 0);
    let clientTileCounter = 0;

    const clientPhotoTiles =
      clientPhotoSections.length > 0 ? (
        <div className="flex flex-col gap-5">
          {clientPhotoSections.map((section, sectionIdx) => {
            const imgCount = section.files.filter(isImageFile).length;
            const vidCount = section.files.filter(isVideoFile).length;
            const sectionCountLabel = [
              imgCount > 0 ? `${imgCount} photo${imgCount === 1 ? "" : "s"}` : null,
              vidCount > 0 ? `${vidCount} video${vidCount === 1 ? "" : "s"}` : null,
            ]
              .filter(Boolean)
              .join(" · ");

            return (
              <section
                key={section.name}
                className={
                  sectionIdx === 0 ? "space-y-2.5" : "space-y-2.5 pt-4 border-t"
                }
                style={
                  sectionIdx === 0
                    ? undefined
                    : { borderColor: "var(--recap-border, var(--spark-border))" }
                }
              >
                <p
                  className="text-xs font-semibold m-0"
                  style={{ color: "var(--recap-text, var(--spark-text))" }}
                >
                  {section.name}
                  {sectionCountLabel ? (
                    <span className="ml-1.5 font-normal tab-num" style={muted}>
                      · {sectionCountLabel}
                    </span>
                  ) : null}
                </p>
                <div
                  // Phone: keep 2 cols (auto-fill@150px collapses to 1 under layout padding).
                  // sm+: densify with auto-fill as the pane widens.
                  className="grid grid-cols-2 gap-2.5 sm:gap-3 sm:[grid-template-columns:repeat(auto-fill,minmax(150px,1fr))]"
                >
                  {section.files.map((file) => {
                    const tileIdx = clientTileCounter++;
                    if (isVideoFile(file)) {
                      const src = videoSrc(file);
                      return (
                        <button
                          key={file.id}
                          type="button"
                          onClick={() => openVideo(file)}
                          title={file.name || undefined}
                          className="group relative block aspect-[4/3] w-full overflow-hidden rounded-lg text-left p-0 cursor-pointer"
                          style={{
                            background:
                              "var(--spark-surface-2, rgba(20, 22, 15, 0.04))",
                          }}
                        >
                          <RecapVideoThumb src={src} />
                        </button>
                      );
                    }
                    const src = displaySrc(file);
                    const idx = flatImages.findIndex((img) => img.id === file.id);
                    return (
                      <button
                        key={file.id}
                        type="button"
                        onClick={() => {
                          if (idx >= 0) setPreviewIndex(idx);
                        }}
                        title={file.name || undefined}
                        className="group block aspect-[4/3] w-full overflow-hidden rounded-lg text-left p-0 cursor-zoom-in"
                        style={{
                          background:
                            "var(--spark-surface-2, rgba(20, 22, 15, 0.04))",
                        }}
                      >
                        <RecapPhotoImg
                          displayUrl={src}
                          rawUrl={rawSrc(file)}
                          width={400}
                          eager={tileIdx < 12}
                          alt={`${section.name}${previewStoreLabel ? ` · ${previewStoreLabel}` : ""}`}
                          className="h-full w-full"
                          imgClassName="transition-transform duration-200 group-hover:scale-[1.02]"
                        />
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <p className="text-sm" style={muted}>
          No photos on this recap yet.
        </p>
      );

    const clientInner = (
      <>
        {/* Full main-pane width (no max-w-5xl/7xl) — kills the empty right rail. */}
        <div className="space-y-6 w-full">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <Link
              to={backToListUrl}
              className="mono text-[11px] transition"
              style={{
                letterSpacing: "0.14em",
                color: "rgba(var(--spark-ink-rgb),0.45)",
              }}
            >
              ← {backLabel}
              {displayRecapName ? ` / ${displayRecapName}` : ""}
            </Link>
            <div className="flex items-center gap-2 flex-wrap">
              {repeatHref ? (
                <Link
                  to={repeatHref}
                  className="px-4 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap no-underline inline-flex items-center"
                  style={ghostBtn}
                >
                  + Book repeat demo
                </Link>
              ) : null}
              {flatImages.length > 0 ? (
                <button
                  type="button"
                  data-testid="client-recap-photos-zip-btn"
                  onClick={() => void handleDownloadPhotos()}
                  disabled={isZipping}
                  className="px-4 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap cursor-pointer disabled:opacity-50"
                  style={ghostBtn}
                  title={`Download all ${flatImages.length} photos as a ZIP archive`}
                >
                  {isZipping
                    ? `Zipping ${flatImages.length}…`
                    : `Photos (.zip)`}
                </button>
              ) : null}
              <DownloadRingButton
                onClick={handleGeneratePdf}
                busy={isGeneratingPdf}
                idleLabel={existingPdfUrl ? "Download PDF" : "PDF"}
                busyLabel="Generating…"
                doneLabel="PDF ready"
                successCount={pdfDoneCount}
                className="px-4 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap"
                style={{ ...ghostBtn, opacity: isGeneratingPdf ? 0.5 : 1 }}
                title={
                  existingPdfUrl
                    ? "Download the ready PDF (regenerates if missing)"
                    : "Generate and download this recap as a PDF"
                }
              />
              <button
                onClick={() => {
                  if (!recap.shareToken) {
                    showAlert("Share link isn't ready yet.", "warning");
                    return;
                  }
                  setShareOpen(true);
                }}
                className="px-4 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap"
                style={ghostBtn}
              >
                Share
              </button>
            </div>
          </div>

          <RecapDocument
            status={recap.approved ? "APPROVED" : "DRAFT"}
            brandLogoUrl={useAuthStore.getState().tenantMeta?.logo}
          >
          <div className="space-y-6">
          <div className="spark-card p-6">
            {recap.isThirdParty ? (
              <div className="flex items-center gap-2 flex-wrap mb-2">
                <ThirdPartyRecapBadge notInTotals={recap.excludeFromAggregates} />
              </div>
            ) : recap.sourceLabel || recap.coActivation?.brandNames?.length ? (
              <div className="flex items-center gap-2 flex-wrap mb-2">
                <RecapSourceBadge label={recap.sourceLabel} />
                <RecapSourceBadge label={coActivationLabel(recap.coActivation?.brandNames)} />
              </div>
            ) : null}
            <h1
              className="editorial-serif text-3xl font-medium"
              style={{ letterSpacing: "-0.02em" }}
            >
              {displayRecapName}
            </h1>
            <p className="mt-1 recap-doc-kicker">
              {recap.isThirdParty ? "3rd Party Recap" : "Field recap"}
              {" · "}
              {place || "—"}
              {" · "}
              {formatDate(recap.event?.date ?? recap.eventDate ?? null)}
            </p>
          </div>

          {/* Engagements / Sold / Conv / Photos — under title, above photos + fields. */}
          {reviewKpis.length > 0 ? (
            <RecapKpiStrip
              items={reviewKpis.map((k, i) => ({
                label: k.label,
                value: k.value,
                glow: i === 0,
              }))}
            />
          ) : null}

          {/* Full-width body: field cards in a 2-col grid; photos on the right
              (xl flex sibling — no fake row-span). Mobile: photos first. */}
          <div className="flex flex-col xl:flex-row gap-6 items-start">
            <div
              ref={evidenceRef}
              className="spark-card p-5 sm:p-6 order-1 w-full xl:order-2 xl:w-[min(42%,32rem)] xl:shrink-0 xl:sticky xl:top-4"
            >
              <p
                className="mono text-[11px] mb-4"
                style={{ letterSpacing: "0.18em", color: "var(--recap-muted, #5c6154)" }}
              >
                PHOTOS · {flatImages.length}
                {flatVideos.length > 0
                  ? ` · ${flatVideos.length} VIDEO${flatVideos.length === 1 ? "" : "S"}`
                  : ""}
              </p>
              {clientPhotoTiles}
            </div>

            <div className="order-2 xl:order-1 flex-1 min-w-0 grid grid-cols-1 lg:grid-cols-2 gap-6">
              <RecapShareFieldSections
                className="contents"
                sections={customFieldsBySection.map((section) => ({
                  name: section.name,
                  fields: section.fields
                    .filter(customFieldHasDisplayValue)
                    .map((field) => ({
                      name: field.name,
                      value: field.value,
                    })),
                }))}
              />

              <div className="lg:col-span-2">
                <Suspense
                  fallback={
                    <div
                      className="spark-card min-h-[120px] p-5 spark-skeleton-bar"
                      aria-hidden="true"
                    />
                  }
                >
                  <RecapClientSignoff
                    existingStatus={recap.clientSignoffStatus}
                    existingComment={recap.clientSignoffComment}
                    existingAt={recap.clientSignoffAt}
                    resolutionNote={recap.clientSignoffResolutionNote}
                    resolvedAt={recap.clientSignoffResolvedAt}
                    resolvedBy={recap.clientSignoffResolvedBy}
                    busy={isSigningOff}
                    approved={recap.approved}
                    onApprove={() => handleApprove(false)}
                    approving={isApproving || approvePhase !== "idle"}
                    onSubmit={(status, comment) => {
                      commitSignoff({
                        variables: {
                          input: {
                            customRecapId: recap.id,
                            status,
                            comment,
                          },
                        },
                        onCompleted: (res) => {
                          if (res.submitRecapClientSignoff?.success) {
                            showAlert(
                              status === "has_feedback"
                                ? "Feedback sent to the Ignite team."
                                : "Marked as looking great!",
                              "success",
                            );
                            onRefresh();
                          } else {
                            showAlert(
                              res.submitRecapClientSignoff?.message ??
                                "Couldn't save sign-off.",
                              "error",
                            );
                          }
                        },
                        onError: (err) => showAlert(err.message, "error"),
                      });
                    }}
                  />
                </Suspense>
              </div>
            </div>
          </div>
          </div>
          </RecapDocument>
        </div>

        {currentPreview && (
          <Suspense fallback={null}>
            <ImagePreviewModal
              image={{
                name: currentPreview.name ?? "Field photo",
                file: currentPreviewSrc,
                rawFile: rawSrc(currentPreview),
                section: currentPreview.fileRecapCategory?.name ?? null,
                store: previewStoreLabel || null,
                date: previewDateLabel || null,
              }}
              images={flatImages.map((file) => ({
                name: file.name ?? "Field photo",
                file: displaySrc(file),
                rawFile: rawSrc(file),
                section: file.fileRecapCategory?.name ?? null,
                store: previewStoreLabel || null,
                date: previewDateLabel || null,
              }))}
              index={previewIndex ?? 0}
              onClose={closePreview}
              onIndex={setPreviewIndex}
            />
          </Suspense>
        )}
        {videoModal}

        {shareOpen && recap.shareToken && (
          <Suspense fallback={null}>
            <ShareRecapModal
              recapId={recap.id}
              kind="custom"
              shareToken={recap.shareToken}
              recapName={displayRecapName}
              onClose={() => setShareOpen(false)}
            />
          </Suspense>
        )}
      </>
    );
    return <ClientTenantRecapBrand>{clientInner}</ClientTenantRecapBrand>;
  }
  return inner;
};

export default function RecapCustomView() {
  // Keep refreshKey above Suspense so a suspending refetch can't remount
  // the inner tree and reset the key back to 0 (stale store).
  const [refreshKey, setRefreshKey] = useState(0);
  const handleRefresh = useCallback(() => setRefreshKey((k) => k + 1), []);
  return (
    <Layout>
      <Suspense fallback={<RecapDetailSkeleton />}>
        <RecapCustomViewInner
          refreshKey={refreshKey}
          onRefresh={handleRefresh}
        />
      </Suspense>
    </Layout>
  );
}
