import Layout from "@/layout/Layout";
import { RecapQuery } from "@/api/queries/RecapQuery";
import type { RecapQuery as RecapQueryType } from "@/api/queries/__generated__/RecapQuery.graphql";
import { GenerateRecapPdfMutation } from "@api/mutations/GenerateRecapPdfMutation";
import type { GenerateRecapPdfMutation as GenerateRecapPdfMutationType } from "@api/mutations/__generated__/GenerateRecapPdfMutation.graphql";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { useParams, useLocation, useSearchParams } from "react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatDate, formatLocalDateTime } from "@/utils";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  ClipboardList,
  Clock,
  FileDown,
  Goal,
  Loader2,
  MapPin,
  MapPinHouse,
  MessageSquare,
  Package,
  ShoppingCart,
  Star,
  Store,
  UserCheck,
  Users,
} from "lucide-react";
import { useAlertStore } from "@store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import { formatEventDisplayTitle } from "@/utils/eventDisplayTitle";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkGhostButton, { SparkGhostLink } from "@/shared/SparkGhostButton";
import { ImagePreviewModal } from "./components/ImagePreviewModal";
import { RecapDocument } from "@/recap/RecapDocument";
import { recapsListHrefFromReturn } from "./recapListFilters";
import { decodeHeicToJpegBlob } from "@/utils/heicDecode";

const KpiCardContainer = ({
  title,
  icon,
  children,
  className = "",
}: {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) => (
  <div
    className={`spark-card p-5 space-y-4 ${className}`.trim()}
    style={{
      background: "var(--spark-surface)",
      border: "1px solid var(--spark-border)",
    }}
  >
    <div className="flex items-center gap-2">
      {icon}
      <h3
        className="text-base font-semibold m-0"
        style={{ color: "var(--spark-text)" }}
      >
        {title}
      </h3>
    </div>
    {children}
  </div>
);

const Gallery3DCard = ({
  src,
  alt,
  debugName,
  isLoading,
  onClick,
}: {
  src: string;
  alt: string;
  debugName?: string;
  isLoading?: boolean;
  onClick?: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="spark-card hov group block w-full overflow-hidden text-left cursor-pointer p-0"
    style={{
      background: "var(--spark-surface)",
      border: "1px solid var(--spark-border)",
    }}
  >
    <figure
      className="w-full aspect-4/3 overflow-hidden m-0"
      style={{ background: "var(--spark-bg)" }}
    >
      {isLoading ? (
        <div
          className="flex h-full w-full items-center justify-center"
          style={{ color: "var(--spark-text-meta)" }}
        >
          <div className="flex flex-col items-center gap-2.5">
            <Loader2
              className="w-5 h-5 animate-spin"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="text-xs font-medium">Loading image...</span>
          </div>
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          className="w-full h-full object-contain transition-transform duration-200 group-hover:scale-[1.02]"
          onError={(event) => {
            console.error("Gallery image failed to render", {
              debugName,
              src,
              currentSrc: event.currentTarget.currentSrc,
              naturalWidth: event.currentTarget.naturalWidth,
              naturalHeight: event.currentTarget.naturalHeight,
            });
          }}
        />
      )}
    </figure>
  </button>
);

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

// ======================================================
// PAGE
// ======================================================
const RecapView = () => {
  // ======================================================
  // PARAMS & STATE
  // ======================================================

  const { uuid } = useParams();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const { isClient } = useSparkRole();
  const showAlert = useAlertStore((state) => state.showAlert);

  const [commitGeneratePdf, isExporting] =
    useMutation<GenerateRecapPdfMutationType>(GenerateRecapPdfMutation);

  // ======================================================
  // DATA FETCH
  // ======================================================

  const recapData = useLazyLoadQuery<RecapQueryType>(
    RecapQuery,
    { uuid: uuid ?? "" },
    { fetchPolicy: "store-and-network" },
  );

  const recap = recapData?.recap ?? null;
  const recapFiles = useMemo(() => recap?.recapFiles ?? [], [recap]);

  const returnTarget = useMemo(
    () => resolveInternalReturnPath(location.state),
    [location.state],
  );
  const backToListUrl = useMemo(
    () =>
      returnTarget?.href ??
      recapsListHrefFromReturn({
        searchParams,
        fallbackStatus: recap?.approved ? "approved" : "needs_review",
      }),
    [returnTarget?.href, searchParams, recap?.approved],
  );
  const backLabel = returnTarget ? (returnTarget.label ?? "Back") : "Back to list";

  // ======================================================
  // FILE HELPERS
  // ======================================================

  const getFileLabel = useCallback(
    (file: (typeof recapFiles)[number]) =>
      `${file.file ?? ""} ${file.name ?? ""}`,
    [],
  );

  const isPdfFile = useCallback(
    (file: (typeof recapFiles)[number]) => {
      if (!file.file) return false;
      const extension = file.fileType?.extension?.toLowerCase() ?? "";
      if (extension) return extension === "pdf";
      return /\.pdf$/i.test(getFileLabel(file));
    },
    [getFileLabel],
  );

  const isImageFile = useCallback(
    (file: (typeof recapFiles)[number]) => {
      if (!file.file) return false;
      const extension = file.fileType?.extension?.toLowerCase() ?? "";
      if (extension) return extension === "img";
      return !/\.(pdf|docx?|xlsx?|csv|txt)$/i.test(getFileLabel(file));
    },
    [getFileLabel],
  );

  const isHeicFile = useCallback(
    (file: (typeof recapFiles)[number]) => {
      if (!file.file) return false;
      const extension = file.fileType?.extension?.toLowerCase() ?? "";
      const label = getFileLabel(file);

      if (extension === "heic" || extension === "heif") return true;
      if (/\.(heic|heif)(?:$|[?#])/i.test(label)) return true;

      return false;
    },
    [getFileLabel],
  );

  // ======================================================
  // CATEGORIES
  // ======================================================

  type RecapFile = (typeof recapFiles)[number];

  const categories = useMemo(() => {
    if (recapFiles.length === 0) return [];

    const categoryMap = new Map<string, { name: string; files: RecapFile[] }>();
    const preferredOrder = [
      "sampling photos",
      "table setup",
      "retailer photos",
    ];
    const preferredOrderIndex = new Map(
      preferredOrder.map((name, index) => [name, index]),
    );

    recapFiles.forEach((file) => {
      const categoryName = file.fileRecapCategory?.name ?? "Uncategorized";

      if (!categoryMap.has(categoryName)) {
        categoryMap.set(categoryName, { name: categoryName, files: [] });
      }

      categoryMap.get(categoryName)!.files.push(file);
    });

    return Array.from(categoryMap.values()).sort((a, b) => {
      const aName = a.name.trim().toLowerCase();
      const bName = b.name.trim().toLowerCase();

      if (aName === "receipts" && bName !== "receipts") return 1;
      if (bName === "receipts" && aName !== "receipts") return -1;

      const aPreferredIndex = preferredOrderIndex.get(aName);
      const bPreferredIndex = preferredOrderIndex.get(bName);

      if (aPreferredIndex !== undefined && bPreferredIndex !== undefined) {
        return aPreferredIndex - bPreferredIndex;
      }

      if (aPreferredIndex !== undefined) return -1;
      if (bPreferredIndex !== undefined) return 1;

      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
  }, [recapFiles]);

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
  const [imageSources, setImageSources] = useState<Record<string, string>>({});
  const [convertingImageIds, setConvertingImageIds] = useState<string[]>([]);

  useEffect(() => {
    let isCancelled = false;
    const objectUrls: string[] = [];

    const resolveImageSources = async () => {
      const heicImageIds = flatImages
        .filter((file) => isHeicFile(file))
        .map((file) => file.id);

      setConvertingImageIds(heicImageIds);

      const nextSources = await Promise.all(
        flatImages.map(async (file) => {
          const fallbackSrc = file.file ?? "";
          const heicDetected = isHeicFile(file);

          console.info("Recap image resolution started", {
            fileId: file.id,
            fileName: file.name,
            fileUrl: fallbackSrc,
            fileTypeExtension: file.fileType?.extension ?? null,
            heicDetected,
          });

          if (!fallbackSrc || !heicDetected) {
            return [file.id, fallbackSrc] as const;
          }

          try {
            const response = await fetch(fallbackSrc);
            if (!response.ok) {
              throw new Error(
                `Failed to fetch HEIC image: ${response.status} ${response.statusText}`,
              );
            }

            const blob = await response.blob();
            const convertedBlob = await decodeHeicToJpegBlob(blob, {
              quality: 0.92,
            });

            const objectUrl = URL.createObjectURL(convertedBlob);
            objectUrls.push(objectUrl);

            console.info("HEIC image converted successfully", {
              fileId: file.id,
              fileName: file.name,
              originalUrl: fallbackSrc,
              convertedType: convertedBlob.type,
              convertedSize: convertedBlob.size,
              objectUrl,
            });

            return [file.id, objectUrl] as const;
          } catch (error) {
            const normalizedError =
              error instanceof Error
                ? {
                    name: error.name,
                    message: error.message,
                    stack: error.stack,
                  }
                : error;

            console.error("Failed to convert HEIC image", {
              fileId: file.id,
              fileName: file.name,
              fileUrl: fallbackSrc,
              fileTypeExtension: file.fileType?.extension ?? null,
              error: normalizedError,
            });
            return [file.id, fallbackSrc] as const;
          }
        }),
      );

      if (isCancelled) {
        objectUrls.forEach((url) => URL.revokeObjectURL(url));
        return;
      }

      setImageSources(Object.fromEntries(nextSources));
      setConvertingImageIds([]);
    };

    void resolveImageSources();

    return () => {
      isCancelled = true;
      setConvertingImageIds([]);
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [flatImages, isHeicFile]);

  // ======================================================
  // IMAGE CONTROLS
  // ======================================================

  const closePreview = useCallback(() => {
    setPreviewIndex(null);
  }, []);

  // Keyboard (Esc / ← / → / zoom) lives on PhotoLightbox.

  // ======================================================
  // EXPORT PDF
  // ======================================================

  const handleExportPdf = useCallback(() => {
    if (!recap?.id) return;

    commitGeneratePdf({
      variables: { input: { id: recap.id } },
      onCompleted: (response) => {
        const payload = response.generateRecapPdf;

        if (payload.success) {
          const fileUrl = payload.recapFile?.file;

          if (fileUrl) {
            const newTab = window.open(
              fileUrl,
              "_blank",
              "noopener,noreferrer",
            );

            if (!newTab) {
              window.location.assign(fileUrl);
              showAlert("Popup blocked. Opened PDF in this tab.", "warning");
            } else {
              showAlert(
                payload.message ?? "PDF generated successfully",
                "success",
              );
            }
          } else {
            showAlert("PDF generated but file URL is missing", "warning");
          }
        } else {
          showAlert(payload.message ?? "Failed to generate PDF", "error");
        }
      },
      onError: (error) => {
        showAlert(error.message, "error");
      },
    });
  }, [commitGeneratePdf, recap?.id, showAlert]);

  // ======================================================
  // EARLY RETURNS
  // ======================================================

  if (!uuid) {
    return (
      <Layout>
        <div className="spark-page spark-fade-in spark-scale w-full max-w-5xl space-y-5">
          <SparkPageHeader
            title="Event Recap"
            support="View approved event performance metrics, feedback, and photos."
          />
          <div
            role="alert"
            className="spark-card max-w-2xl p-6 space-y-3"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              <AlertTriangle
                size={16}
                strokeWidth={1.75}
                style={{ color: "var(--spark-orange)" }}
                aria-hidden="true"
              />
              <span>Missing recap identifier</span>
            </div>
            <p
              className="text-sm m-0"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Recap id is missing.
            </p>
            <div>
              <SparkGhostLink
                to={backToListUrl}
                className="!py-1.5 !px-3 !text-xs"
              >
                <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>{backLabel}</span>
              </SparkGhostLink>
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  if (!recap || !recap.approved) {
    return (
      <Layout>
        <div className="spark-page spark-fade-in spark-scale w-full max-w-5xl space-y-5">
          <SparkPageHeader
            title="Event Recap"
            support="View approved event performance metrics, feedback, and photos."
          />
          <div
            role="alert"
            className="spark-card max-w-2xl p-6 space-y-3"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              <AlertTriangle
                size={16}
                strokeWidth={1.75}
                style={{ color: "var(--spark-orange)" }}
                aria-hidden="true"
              />
              <span>Recap unavailable</span>
            </div>
            <p
              className="text-sm m-0"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Recap not found.
            </p>
            <div>
              <SparkGhostLink
                to={backToListUrl}
                className="!py-1.5 !px-3 !text-xs"
              >
                <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>{backLabel}</span>
              </SparkGhostLink>
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  // ======================================================
  // DATA NORMALIZATION
  // ======================================================

  const storeManagers = recap.requestStoreManagers ?? [];
  const ambassadors = recap.ambassadors ?? [];

  const engagement = recap.consumerEngagements?.[0] ?? null;
  const totalConsumers = engagement?.totalConsumer ?? 0;
  const firstTimeConsumers = engagement?.firstTimeConsumers ?? 0;
  const brandAwareConsumers = engagement?.brandAwareConsumers ?? 0;
  const willingToPurchase = engagement?.willingToPurchaseConsumers ?? 0;
  const notWillingToPurchase = engagement?.notWillingConsumers ?? 0;

  const totalEngagements = recap.totalEngagements ?? 0;
  const accountSpend = recap.accountSpendAmount;
  const statusLabel = recap.approved ? "APPROVED" : "DRAFT";
  const tenantSlug = recap.event?.tenant?.slug?.toLowerCase() ?? "";
  const isBaEventRecapTenant =
    tenantSlug === "total-wireless" || tenantSlug === "g7-entertainment";
  const canViewMarketContext =
    tenantSlug === "begoat" || tenantSlug === "zeroes";
  const hasMarketContext =
    !!recap.trafficDescription || !!recap.competitivePresence;

  const productsSold = recap.productsSold ?? 0;
  const totalCansSold = recap.totalCansSold ?? 0;
  const totalPacksSold = recap.totalPacksSold ?? 0;
  // const totalEarnings = recap.totalEarnings ?? 0;

  const hasSalesData =
    recap.productsSold !== null ||
    recap.totalCansSold !== null ||
    recap.totalPacksSold !== null;
  // recap.totalEarnings !== null;

  const currentPreview =
    flatImages && previewIndex !== null ? flatImages[previewIndex] : null;
  const currentPreviewSrc = currentPreview
    ? (imageSources[currentPreview.id] ?? currentPreview.file ?? "")
    : "";

  const displayTitleInfo = formatEventDisplayTitle({
    rawName: recap.name,
    retailerName: recap.event?.request?.retailer?.name ?? null,
    address: recap.event?.address ?? null,
    brandName: recap.event?.tenant?.name ?? null,
    forClient: isClient,
  });
  const displayRecapTitle = displayTitleInfo.title || recap.name;
  const headerSupport = displayTitleInfo.subtitle
    ? `Event Recap Summary · ${displayTitleInfo.subtitle}`
    : "Event Recap Summary";
  const showStoredNameLine =
    !isClient &&
    Boolean(displayTitleInfo.originalName) &&
    displayTitleInfo.originalName !== displayRecapTitle;

  return (
    <Layout>
      <div className="spark-page spark-page-wide spark-fade-in spark-scale w-full space-y-5">
        <div>
          <SparkGhostLink
            to={backToListUrl}
            className="!py-1.5 !px-2.5 !text-xs"
          >
            <ArrowLeft
              className="w-3.5 h-3.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{backLabel}</span>
          </SparkGhostLink>
        </div>

        <RecapDocument status={statusLabel}>
          {/* ======================================================
          HEADER
      ====================================================== */}
          <div
            className="spark-card p-5 md:p-6 mb-6 space-y-4"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <SparkPageHeader
              title={displayRecapTitle}
              support={headerSupport}
              action={
                <SparkGhostButton
                  className="!py-2 !px-4 !text-xs"
                  onClick={handleExportPdf}
                  disabled={isExporting}
                >
                  {isExporting ? (
                    <>
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>Exporting...</span>
                    </>
                  ) : (
                    <>
                      <FileDown
                        className="w-3.5 h-3.5"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>Export PDF</span>
                    </>
                  )}
                </SparkGhostButton>
              }
            />
            {showStoredNameLine ? (
              <p
                className="text-xs m-0 -mt-2"
                style={{ color: "var(--spark-text-meta)" }}
                data-no-print=""
              >
                Stored name: {displayTitleInfo.originalName}
              </p>
            ) : null}

            {/* META INFO */}
            <div
              className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              <div className="flex items-center gap-1.5 tab-num">
                <Calendar
                  className="w-4 h-4 shrink-0"
                  style={{ color: "var(--spark-text-meta)" }}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  {formatDate(
                    recap.event?.date ?? recap.event?.request?.date ?? null,
                  )}
                </span>
              </div>

              <div className="flex items-center gap-1.5 tab-num">
                <Clock
                  className="w-4 h-4 shrink-0"
                  style={{ color: "var(--spark-text-meta)" }}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  {formatLocalDateTime(recap.event?.startTime ?? null, {
                    hour12: true,
                  })}{" "}
                  –{" "}
                  {formatLocalDateTime(recap.event?.endTime ?? null, {
                    hour12: true,
                  })}
                </span>
              </div>

              {recap.event?.address && (
                <div className="flex items-center gap-1.5">
                  <MapPin
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--spark-text-meta)" }}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{recap.event.address}</span>
                </div>
              )}
            </div>

            {/* CHIPS */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {recap.event?.eventType?.name && (
                <span className="chip chip-muted">
                  {recap.event.eventType.name}
                </span>
              )}

              {recap.event?.isNational ? (
                <span className="chip chip-sky">
                  <MapPinHouse
                    className="w-3.5 h-3.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  National Event
                </span>
              ) : (
                <span className="chip chip-sky">
                  <MapPin
                    className="w-3.5 h-3.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  No National Event
                </span>
              )}

              {/* Status */}
              <span className="chip chip-lime">{statusLabel}</span>
            </div>
          </div>

          {/* ======================================================
            KPI GRID
        ====================================================== */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-6">
            {!isBaEventRecapTenant && (
              <KpiCardContainer
                title="Store Managers"
                icon={
                  <Store
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--spark-lime)" }}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                }
              >
                <div className="space-y-3">
                  {storeManagers.length === 0 ? (
                    <p
                      className="text-sm m-0"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      No store managers linked to this recap.
                    </p>
                  ) : (
                    storeManagers.map((m) => (
                      <div key={m.id} className="flex items-center gap-3">
                        <div
                          className="w-10 h-10 rounded-full flex items-center justify-center font-medium text-sm shrink-0"
                          style={{
                            background: "var(--spark-bg)",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text)",
                          }}
                        >
                          {m.name?.[0]}
                        </div>
                        <div>
                          <p
                            className="font-medium text-sm m-0"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {m.name}
                          </p>
                          <p
                            className="text-xs m-0 mt-0.5 tab-num"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {m.phone}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </KpiCardContainer>
            )}

            <KpiCardContainer
              title="Ambassadors"
              icon={
                <Users
                  className="w-4 h-4 shrink-0"
                  style={{ color: "var(--spark-lime)" }}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              }
            >
              <div className="space-y-3">
                {ambassadors.length === 0 ? (
                  <p
                    className="text-sm m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    No ambassadors linked to this recap.
                  </p>
                ) : (
                  ambassadors.map((a) => {
                    const fullName =
                      `${a.user?.firstName ?? ""} ${a.user?.lastName ?? ""}`.trim() ||
                      "Ambassador";

                    const rating = a.rating ?? 0;

                    return (
                      <div
                        key={a.id}
                        className="flex items-start justify-between gap-3"
                      >
                        {/* LEFT */}
                        <div className="space-y-1">
                          <p
                            className="text-sm font-medium m-0"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {fullName}
                          </p>

                          {a.address && (
                            <p
                              className="text-xs whitespace-pre-line m-0"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              {a.address}
                            </p>
                          )}
                        </div>

                        {/* RIGHT – RATING */}
                        {rating > 0 && (
                          <div className="flex items-center gap-1 shrink-0">
                            {Array.from({ length: rating }).map((_, i) => (
                              <Star
                                key={i}
                                className="w-4 h-4"
                                style={{
                                  color: "var(--spark-orange)",
                                  fill: "var(--spark-orange)",
                                }}
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </KpiCardContainer>

            {!isBaEventRecapTenant && (
              <KpiCardContainer
                title="KPIs"
                icon={
                  <Goal
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--spark-lime)" }}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                }
              >
                {!hasSalesData ? (
                  <p
                    className="text-sm m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    No sales data recorded for this event.
                  </p>
                ) : (
                  <>
                    <div
                      className="flex justify-between items-center rounded-lg p-3"
                      style={{
                        background: "var(--spark-bg)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      <span
                        className="text-sm font-medium"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        Total Engagements
                      </span>
                      <span
                        className="text-xl font-bold tab-num"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {totalEngagements}
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      <div
                        className="flex justify-between text-sm rounded-lg p-3"
                        style={{ border: "1px solid var(--spark-border)" }}
                      >
                        <span style={{ color: "var(--spark-text-secondary)" }}>
                          Products Sold
                        </span>
                        <span
                          className="font-medium tab-num"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {productsSold}
                        </span>
                      </div>
                      <div
                        className="flex justify-between text-sm rounded-lg p-3"
                        style={{ border: "1px solid var(--spark-border)" }}
                      >
                        <span style={{ color: "var(--spark-text-secondary)" }}>
                          Total Cans Sold
                        </span>
                        <span
                          className="font-medium tab-num"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {totalCansSold}
                        </span>
                      </div>
                      <div
                        className="flex justify-between text-sm rounded-lg p-3"
                        style={{ border: "1px solid var(--spark-border)" }}
                      >
                        <span style={{ color: "var(--spark-text-secondary)" }}>
                          Total Packs Sold
                        </span>
                        <span
                          className="font-medium tab-num"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {totalPacksSold}
                        </span>
                      </div>
                      {accountSpend !== null ? (
                        <div
                          className="flex justify-between text-sm rounded-lg p-3"
                          style={{ border: "1px solid var(--spark-border)" }}
                        >
                          <span
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            Account Spend
                          </span>
                          <span
                            className="font-medium tab-num"
                            style={{ color: "var(--spark-text)" }}
                          >
                            ${accountSpend?.toFixed(2)}
                          </span>
                        </div>
                      ) : (
                        <div
                          className="flex justify-between text-sm rounded-lg p-3"
                          style={{ border: "1px solid var(--spark-border)" }}
                        >
                          <span
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            Account Spend
                          </span>
                          <span className="font-medium">
                            <em style={{ color: "var(--spark-text-meta)" }}>
                              N/A
                            </em>
                          </span>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </KpiCardContainer>
            )}

            <KpiCardContainer
              title="Consumer Engagement"
              icon={
                <UserCheck
                  className="w-4 h-4 shrink-0"
                  style={{ color: "var(--spark-lime)" }}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              }
            >
              {totalConsumers === 0 ? (
                <p
                  className="text-sm m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  No consumer engagements recorded.
                </p>
              ) : (
                <>
                  <div
                    className="flex justify-between items-center rounded-lg p-3"
                    style={{
                      background: "var(--spark-bg)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <span
                      className="text-sm font-medium"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      Total Consumers
                    </span>
                    <span
                      className="text-xl font-bold tab-num"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {totalConsumers}
                    </span>
                  </div>

                  {!isBaEventRecapTenant && (
                    <div className="space-y-2.5">
                      <div
                        className="flex justify-between text-sm rounded-lg p-3"
                        style={{ border: "1px solid var(--spark-border)" }}
                      >
                        <span style={{ color: "var(--spark-text-secondary)" }}>
                          First-time Consumers
                        </span>
                        <span
                          className="font-medium tab-num"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {firstTimeConsumers}
                        </span>
                      </div>
                      <div
                        className="flex justify-between text-sm rounded-lg p-3"
                        style={{ border: "1px solid var(--spark-border)" }}
                      >
                        <span style={{ color: "var(--spark-text-secondary)" }}>
                          Brand Aware Consumers
                        </span>
                        <span
                          className="font-medium tab-num"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {brandAwareConsumers}
                        </span>
                      </div>
                      <div
                        className="flex justify-between text-sm rounded-lg p-3"
                        style={{ border: "1px solid var(--spark-border)" }}
                      >
                        <span style={{ color: "var(--spark-text-secondary)" }}>
                          Willing to Purchase
                        </span>
                        <span
                          className="font-medium tab-num"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {willingToPurchase}
                        </span>
                      </div>
                      <div
                        className="flex justify-between text-sm rounded-lg p-3"
                        style={{ border: "1px solid var(--spark-border)" }}
                      >
                        <span style={{ color: "var(--spark-text-secondary)" }}>
                          Not Willing to Purchase
                        </span>
                        <span
                          className="font-medium tab-num"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {notWillingToPurchase}
                        </span>
                      </div>
                    </div>
                  )}
                </>
              )}
            </KpiCardContainer>

            {!isBaEventRecapTenant && (
              <KpiCardContainer
                title="Sales Performance"
                className="md:col-span-2"
                icon={
                  <ShoppingCart
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--spark-lime)" }}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                }
              >
                {(recap.salesPerformance?.length ?? 0) === 0 ? (
                  <p
                    className="text-sm m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    No sales performance recorded for this event.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {recap.salesPerformance.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl p-4 space-y-2"
                        style={{
                          background: "var(--spark-bg)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        <div className="flex items-center gap-3">
                          {item.product?.image && (
                            <div
                              className="w-12 h-12 rounded-lg p-1 shrink-0"
                              style={{
                                background: "var(--spark-surface)",
                                border: "1px solid var(--spark-border)",
                              }}
                            >
                              <img
                                src={item.product.image}
                                alt={item.product.name}
                                className="w-full h-full object-contain"
                              />
                            </div>
                          )}
                          <p
                            className="font-semibold text-sm m-0"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {item.product?.name ?? "—"}
                          </p>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span style={{ color: "var(--spark-text-meta)" }}>
                            Type: {item.typeOfGood?.name ?? "—"}
                          </span>
                          <span
                            className="font-bold tab-num"
                            style={{ color: "var(--spark-lime)" }}
                          >
                            ${item.price?.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </KpiCardContainer>
            )}

            {!isBaEventRecapTenant && (
              <KpiCardContainer
                title="Product Samples"
                className="md:col-span-2"
                icon={
                  <Package
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--spark-lime)" }}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                }
              >
                {(recap.productSamples?.length ?? 0) === 0 ? (
                  <p
                    className="text-sm m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    No product samples recorded for this event.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {recap.productSamples.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl p-4 space-y-2"
                        style={{
                          background: "var(--spark-bg)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        <div className="flex items-center gap-3">
                          {item.product?.image && (
                            <div
                              className="w-12 h-12 rounded-lg p-1 shrink-0"
                              style={{
                                background: "var(--spark-surface)",
                                border: "1px solid var(--spark-border)",
                              }}
                            >
                              <img
                                src={item.product.image}
                                alt={item.product.name}
                                className="w-full h-full object-contain"
                              />
                            </div>
                          )}
                          <p
                            className="font-semibold text-sm m-0"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {item.product?.name ?? "—"}
                          </p>
                        </div>
                        <div className="flex justify-between items-center text-sm pt-1">
                          <span style={{ color: "var(--spark-text-meta)" }}>
                            Quantity Distributed
                          </span>
                          <span className="chip chip-lime tab-num">
                            {item.quantity}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </KpiCardContainer>
            )}
          </div>

          {/* ======================================================
          FEEDBACK
      ====================================================== */}
          <div className="grid lg:grid-cols-2 gap-5 mb-6">
            <KpiCardContainer
              title="Account Feedback"
              icon={
                <ClipboardList
                  className="w-4 h-4 shrink-0"
                  style={{ color: "var(--spark-lime)" }}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              }
            >
              {(recap.accountFeedback?.length ?? 0) === 0 ? (
                <p
                  className="text-sm m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  No account feedback recorded for this event.
                </p>
              ) : (
                <div className="space-y-4">
                  {recap.accountFeedback.map((item) => {
                    const hasFeedback = !!item.feedback;
                    const hasDoDifferently = !!item.doDifferentlyFeedback;
                    const hasCorpoCard = !!item.wasCorpoCardUsed;

                    if (!hasFeedback && !hasDoDifferently && !hasCorpoCard) {
                      return null;
                    }

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl p-4 space-y-3"
                        style={{
                          background: "var(--spark-bg)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        {hasDoDifferently && (
                          <div className="space-y-1">
                            <p
                              className="text-xs font-medium m-0"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              What would have been done differently?
                            </p>
                            <p
                              className="text-sm m-0"
                              style={{ color: "var(--spark-text-secondary)" }}
                            >
                              {item.doDifferentlyFeedback}
                            </p>
                          </div>
                        )}

                        {hasCorpoCard && (
                          <div className="space-y-1">
                            <p
                              className="text-xs font-medium m-0"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              Was Corporate Card Used?
                            </p>
                            <p
                              className="text-sm m-0"
                              style={{ color: "var(--spark-text-secondary)" }}
                            >
                              {item.wasCorpoCardUsed ? "Yes" : "No"}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </KpiCardContainer>

            <KpiCardContainer
              title="Consumer Feedback"
              icon={
                <MessageSquare
                  className="w-4 h-4 shrink-0"
                  style={{ color: "var(--spark-lime)" }}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              }
            >
              {(recap.consumerFeedback?.length ?? 0) === 0 ? (
                <p
                  className="text-sm m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  No consumer feedback recorded for this event.
                </p>
              ) : (
                <div className="space-y-4">
                  {recap.consumerFeedback.map((item) => {
                    const hasFeedback = !!item.feedback;
                    const hasQuotes = !!item.quotes;

                    if (!hasFeedback && !hasQuotes) {
                      return null;
                    }

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl p-4 space-y-3"
                        style={{
                          background: "var(--spark-bg)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        {/* FEEDBACK */}
                        {hasFeedback && (
                          <div className="space-y-1">
                            <p
                              className="text-xs font-medium m-0"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              Feedback
                            </p>
                            <p
                              className="text-sm m-0"
                              style={{ color: "var(--spark-text-secondary)" }}
                            >
                              {item.feedback}
                            </p>
                          </div>
                        )}

                        {/* QUOTES */}
                        {hasQuotes && (
                          <div className="space-y-1">
                            <p
                              className="text-xs font-medium m-0"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              Quotes
                            </p>
                            <div
                              className="border-l-2 pl-4 text-sm italic"
                              style={{
                                borderColor: "var(--spark-lime)",
                                color: "var(--spark-text-secondary)",
                              }}
                            >
                              {item.quotes}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </KpiCardContainer>

            {canViewMarketContext && (
              <KpiCardContainer
                title="Market Context"
                icon={
                  <MapPinHouse
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--spark-lime)" }}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                }
              >
                {!hasMarketContext ? (
                  <p
                    className="text-sm m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    No market context recorded for this event.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {recap.trafficDescription && (
                      <div className="space-y-1">
                        <p
                          className="text-xs font-medium m-0"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          Traffic Description
                        </p>
                        <p
                          className="text-sm m-0"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          {recap.trafficDescription}
                        </p>
                      </div>
                    )}

                    {recap.competitivePresence && (
                      <div className="space-y-1">
                        <p
                          className="text-xs font-medium m-0"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          Competitive Presence
                        </p>
                        <p
                          className="text-sm m-0"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          {recap.competitivePresence}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </KpiCardContainer>
            )}
          </div>

          {/* ======================================================
          GALLERY
      ====================================================== */}
          <div
            className="spark-card p-5 md:p-6 space-y-6"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                className="text-lg font-semibold m-0"
                style={{ color: "var(--spark-text)" }}
              >
                Event Gallery
              </h2>
              <span
                className="text-xs font-medium tab-num"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {flatImages.length} photos
              </span>
            </div>

            {categoriesWithImages.length === 0 ? (
              <div
                className="rounded-xl p-4 text-sm"
                style={{
                  background: "var(--spark-bg)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text-secondary)",
                }}
              >
                No images uploaded for this recap.
              </div>
            ) : (
              categoriesWithImages.map((category) => (
                <div key={category.name} className="space-y-4">
                  {/* CATEGORY HEADER */}
                  <div className="flex items-center gap-2.5">
                    <h3
                      className="text-base font-semibold m-0"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {category.name}
                    </h3>
                    <span className="chip chip-muted tab-num">
                      {category.imageFiles.length}
                    </span>
                  </div>

                  {category.imageFiles.length === 0 ? (
                    <p
                      className="text-sm m-0"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      No images in this category.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                      {category.imageFiles.map((file) => {
                        const globalIndex = flatImages.findIndex(
                          (f) => f.id === file.id,
                        );

                        return (
                          <Gallery3DCard
                            key={file.id}
                            src={imageSources[file.id] ?? file.file ?? ""}
                            alt={file.name}
                            debugName={file.name}
                            isLoading={
                              isHeicFile(file) &&
                              !imageSources[file.id] &&
                              convertingImageIds.includes(file.id)
                            }
                            onClick={() => setPreviewIndex(globalIndex)}
                          />
                        );
                      })}
                    </div>
                  )}

                  {category.pdfFiles.length > 0 && (
                    <div className="space-y-4">
                      <h4
                        className="text-sm font-semibold m-0"
                        style={{ color: "var(--spark-text)" }}
                      >
                        PDFs
                      </h4>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                        {category.pdfFiles.map((file) => (
                          <div
                            key={file.id}
                            className="rounded-xl p-4 space-y-3"
                            style={{
                              background: "var(--spark-bg)",
                              border: "1px solid var(--spark-border)",
                            }}
                          >
                            <div className="flex items-center justify-between gap-3">
                              <p
                                className="font-medium text-sm m-0 truncate"
                                style={{ color: "var(--spark-text)" }}
                              >
                                {file.name || "PDF"}
                              </p>
                              <a
                                className="spark-btn-ghost !py-1 !px-3 !text-xs shrink-0"
                                href={file.file ?? ""}
                                download
                                target="_blank"
                                rel="noreferrer"
                              >
                                <FileDown
                                  className="w-3.5 h-3.5"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <span>Download</span>
                              </a>
                            </div>
                            <div
                              className="w-full aspect-4/3 rounded-lg overflow-hidden"
                              style={{
                                background: "var(--spark-surface)",
                                border: "1px solid var(--spark-border)",
                              }}
                            >
                              <iframe
                                src={file.file ?? ""}
                                title={file.name || "PDF preview"}
                                className="w-full h-full"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </RecapDocument>

        {/* ======================================================
          IMAGE PREVIEW MODAL
      ====================================================== */}
        {currentPreview && (
          <ImagePreviewModal
            image={{
              name: currentPreview.name,
              file: currentPreviewSrc,
            }}
            images={flatImages.map((file) => ({
              name: file.name,
              file: imageSources[file.id] ?? file.file ?? "",
            }))}
            index={previewIndex ?? 0}
            onClose={closePreview}
            onIndex={setPreviewIndex}
          />
        )}
      </div>
    </Layout>
  );
};

export default RecapView;
