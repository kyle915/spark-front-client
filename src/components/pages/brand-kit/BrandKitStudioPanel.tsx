import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Aperture,
  Camera,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Frame,
  Image as ImageIcon,
  Layers,
  Loader2,
  Presentation,
  RefreshCw,
  RotateCcw,
  Square,
  Store,
  Upload,
} from "lucide-react";
import { useAlertStore } from "@/store/alertStore";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkThumb from "@/shared/SparkThumb";
import {
  SPARK_STUDIO_SPECIMENS,
  type SparkStudioSpecimenKind,
} from "@/shared/sparkIllustrationRegistry";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { directThumbUrl } from "@/utils/thumb";
import {
  fetchBrandKitStudioStatus,
  generateIdealTastingSetup,
  generatePitchCoverBanner,
  generateRetailShelfConcept,
  generateSkuStudioPackshot,
  revertSkuStudioPackshot,
  type BrandKitStudioStatus,
  type IdealTastingSetupResult,
  type PitchCoverResult,
  type ShelfConceptResult,
  type SkuPackshotResult,
} from "./brandKitStudioClient";
import {
  collectBrandVisualPackEntries,
  downloadBrandVisualPackZip,
} from "./brandVisualPackZip";

export interface StudioSkuOption {
  readonly id: string;
  readonly name: string;
  readonly category?: string | null;
  readonly description?: string | null;
  readonly imageUrl?: string | null;
}

interface BrandKitStudioPanelProps {
  tenantId: string;
  tenantName: string;
  targetMsrp?: string | null;
  trainingUrl?: string | null;
  activeSkus: readonly StudioSkuOption[];
  initialSkuId?: string | null;
  onAssetUpdated: () => void;
}

interface StudioPresetOption {
  readonly label: string;
  readonly value: string;
}

const TABLE_STYLE_PRESETS: readonly StudioPresetOption[] = [
  {
    label: "Specialty Grocer · Matte Charcoal",
    value:
      "Upscale specialty grocery aisle (warm natural light, matte charcoal cloth)",
  },
  {
    label: "Craft Bottle Shop · Warm Oak",
    value:
      "Neighborhood wine & craft beverage shop (wood accents, stainless ice bucket)",
  },
  {
    label: "Club Store Endcap · Crisp White",
    value:
      "Club store endcap demo station (crisp white cloth, high-visibility stack)",
  },
  {
    label: "Outdoor Market · Bright Daylight",
    value:
      "Outdoor farmer's market / festival tasting booth (bright daylight, chilled cooler)",
  },
] as const;

const PITCH_COVER_STYLE_PRESETS: readonly StudioPresetOption[] = [
  {
    label: "Limestone Studio · Daylight",
    value:
      "Editorial light limestone studio (bright daylight, crisp shadow, subtle condensation)",
  },
  {
    label: "Cold-Case Architectural · Chilled",
    value:
      "Modern cold-case retail hero (chilled architectural backdrop, premium beverage lighting)",
  },
  {
    label: "Hospitality Oak · Golden Hour",
    value:
      "Warm hospitality lifestyle (brushed oak surface, golden hour rim lighting)",
  },
  {
    label: "Gallery Minimalist · High Contrast",
    value:
      "Clean minimalist buyer lineup (high-contrast gallery aesthetic, balanced negative space)",
  },
] as const;

const SHELF_CONCEPT_FORMAT_PRESETS: readonly StudioPresetOption[] = [
  {
    label: "Natural Grocer · Eye-Level Cold-Box",
    value:
      "Natural grocer chilled cold-box (eye-level grab-and-go shelf, crisp LED lighting)",
  },
  {
    label: "Specialty Grocer · Aisle Endcap",
    value:
      "Specialty grocery aisle endcap (stacked multi-SKU brand block, warm overhead spotlight)",
  },
  {
    label: "Club Store · Pallet Endcap",
    value:
      "Club store pallet endcap display (high-impact bulk stack, crisp warehouse lighting)",
  },
  {
    label: "Craft Market · Cooler Door",
    value:
      "Neighborhood bottle shop / craft market cooler door (glass-front chilled display)",
  },
  {
    label: "Front-End · Impulse Cooler Rack",
    value:
      "Checkout impulse cooler & grab-and-go front-end rack (high-visibility front-facing)",
  },
] as const;

type BatchSkuStatus = "queued" | "running" | "done" | "error" | "stopped";

interface BatchSkuItem {
  id: string;
  name: string;
  status: BatchSkuStatus;
  error?: string;
}

const FIELD_STYLE: React.CSSProperties = {
  background: "var(--spark-field-bg, var(--spark-surface))",
  border: "1px solid var(--spark-border)",
  color: "var(--spark-text)",
};

const STUDIO_MAT_BG: React.CSSProperties = {
  background:
    "radial-gradient(circle at 50% 35%, rgba(255,255,255,0.92), rgba(242,240,234,0.88) 72%, rgba(232,229,221,0.9))",
  boxShadow: "inset 0 0 0 1px rgba(var(--spark-ink-rgb), 0.08)",
};

const ALPHA_GRID_BG: React.CSSProperties = {
  backgroundImage:
    "linear-gradient(45deg, rgba(128,128,128,0.12) 25%, transparent 25%), linear-gradient(-45deg, rgba(128,128,128,0.12) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(128,128,128,0.12) 75%), linear-gradient(-45deg, transparent 75%, rgba(128,128,128,0.12) 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0",
};

const StudioSpecimenPlate: React.FC<{
  specimen: SparkStudioSpecimenKind;
  aspectClass: string;
  objectPosition?: string;
  figLabel: string;
  caption: string;
  alt: string;
  compact?: boolean;
}> = ({
  specimen,
  aspectClass,
  objectPosition = "object-center",
  figLabel,
  caption,
  alt,
  compact = false,
}) => {
  const spec = SPARK_STUDIO_SPECIMENS[specimen];
  return (
    <figure
      data-studio-specimen={specimen}
      className="m-0 rounded-xl overflow-hidden"
      style={{
        background: "var(--spark-surface-2)",
        border: "1px solid var(--spark-border)",
      }}
    >
      <div className={`relative ${aspectClass} w-full overflow-hidden bg-spark-surface-2`}>
        <img
          src={spec.src}
          width={spec.intrinsicWidth}
          height={spec.intrinsicHeight}
          alt={alt}
          loading="lazy"
          decoding="async"
          className={`w-full h-full object-cover ${objectPosition} block`}
        />
        <span
          className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full mono text-[11px] font-semibold uppercase tracking-[0.12em] bg-[rgba(10,13,9,0.78)] text-white"
          style={{ border: "1px solid rgba(255,255,255,0.18)" }}
        >
          Example specimen
        </span>
      </div>
      <figcaption className={compact ? "p-2.5 space-y-0.5" : "p-3 flex flex-wrap items-center justify-between gap-2"}>
        <div className="flex-1 min-w-[160px] space-y-0.5">
          <span
            className="block mono text-[11px] tab-num"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {figLabel}
          </span>
          <p
            className="text-xs m-0 leading-snug"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {caption}
          </p>
        </div>
        {!compact ? (
          <span className="chip chip-sm chip-muted shrink-0">
            Not yet generated
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
};

const BrandKitStudioPanel: React.FC<BrandKitStudioPanelProps> = ({
  tenantId,
  tenantName,
  targetMsrp,
  trainingUrl,
  activeSkus,
  initialSkuId,
  onAssetUpdated,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);

  const [status, setStatus] = useState<BrandKitStudioStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Tool 1: 1-Click SKU Studio Packshot
  const [selectedSkuId, setSelectedSkuId] = useState<string>(() => {
    if (initialSkuId && activeSkus.some((s) => s.id === initialSkuId)) {
      return initialSkuId;
    }
    return activeSkus[0]?.id ?? "";
  });
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [pickedPreviewUrl, setPickedPreviewUrl] = useState<string | null>(null);
  const [styleNotes, setStyleNotes] = useState("");
  const [generatingPackshot, setGeneratingPackshot] = useState(false);
  const [revertingPackshot, setRevertingPackshot] = useState(false);
  const [packshotResult, setPackshotResult] =
    useState<SkuPackshotResult | null>(null);
  const [compareBeforeUrl, setCompareBeforeUrl] = useState<string | null>(null);
  const [compareSplitPct, setCompareSplitPct] = useState(50);
  const [showAlphaGrid, setShowAlphaGrid] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Batch Polish All SKUs runner
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchItems, setBatchItems] = useState<BatchSkuItem[]>([]);
  const batchStopRef = useRef(false);

  // Tool 2: Ideal Tasting Table Setup Reference Card
  const [tableStyle, setTableStyle] = useState<string>(
    TABLE_STYLE_PRESETS[0].value,
  );
  const [setupNotes, setSetupNotes] = useState("");
  const [generatingSetup, setGeneratingSetup] = useState(false);
  const [setupResult, setSetupResult] =
    useState<IdealTastingSetupResult | null>(null);

  // Tool 3: Buyer Proof Pack / Pitch Cover Banner (16:9)
  const [coverStyle, setCoverStyle] = useState<string>(
    PITCH_COVER_STYLE_PRESETS[0].value,
  );
  const [coverNotes, setCoverNotes] = useState("");
  const [generatingCover, setGeneratingCover] = useState(false);
  const [coverResult, setCoverResult] = useState<PitchCoverResult | null>(null);
  const [copiedCoverUrl, setCopiedCoverUrl] = useState(false);

  // Tool 4: Retailer Endcap / Cold-Box Concept Visualizer (16:9)
  const [shelfFormat, setShelfFormat] = useState<string>(
    SHELF_CONCEPT_FORMAT_PRESETS[0].value,
  );
  const [targetRetailer, setTargetRetailer] = useState("");
  const [shelfNotes, setShelfNotes] = useState("");
  const [generatingShelf, setGeneratingShelf] = useState(false);
  const [shelfResult, setShelfResult] = useState<ShelfConceptResult | null>(
    null,
  );
  const [copiedShelfUrl, setCopiedShelfUrl] = useState(false);

  // 1-Click Brand Visual Pack (.zip) exporter
  const [packingZip, setPackingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState<string | null>(null);

  useEffect(() => {
    if (initialSkuId && activeSkus.some((s) => s.id === initialSkuId)) {
      setSelectedSkuId(initialSkuId);
    } else if (!selectedSkuId && activeSkus.length > 0) {
      setSelectedSkuId(activeSkus[0].id);
    }
  }, [initialSkuId, activeSkus, selectedSkuId]);

  useEffect(() => {
    let active = true;
    setStatusLoading(true);
    setStatusError(null);
    fetchBrandKitStudioStatus(tenantId)
      .then((res) => {
        if (!active) return;
        setStatus(res);
        setStatusLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setStatusError(
          err instanceof Error
            ? err.message
            : "Could not load Visual Studio status.",
        );
        setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tenantId]);

  useEffect(() => {
    return () => {
      if (pickedPreviewUrl) URL.revokeObjectURL(pickedPreviewUrl);
    };
  }, [pickedPreviewUrl]);

  const selectedSku = useMemo(
    () => activeSkus.find((s) => s.id === selectedSkuId) ?? null,
    [activeSkus, selectedSkuId],
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (pickedPreviewUrl) URL.revokeObjectURL(pickedPreviewUrl);
    setPickedFile(file);
    setPickedPreviewUrl(file ? URL.createObjectURL(file) : null);
    setPackshotResult(null);
  };

  const canGeneratePackshot =
    Boolean(status?.available) &&
    Boolean(selectedSku) &&
    Boolean(pickedFile || selectedSku?.imageUrl) &&
    !generatingPackshot;

  const handleGeneratePackshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSku || !canGeneratePackshot) return;
    const beforeSnapshotUrl = pickedPreviewUrl || selectedSku.imageUrl || null;
    setGeneratingPackshot(true);
    try {
      const res = await generateSkuStudioPackshot({
        tenantId,
        productId: selectedSku.id,
        file: pickedFile,
        styleNotes,
      });
      setPackshotResult(res);
      setCompareBeforeUrl(res.previousImageUrl || beforeSnapshotUrl);
      setCompareSplitPct(50);
      showAlert(
        `Saved transparent studio packshot for ${res.productName} across Brand Kit, Scorecards & Training Hub.`,
        "success",
      );
      onAssetUpdated();
    } catch (err) {
      showAlert(
        err instanceof Error
          ? err.message
          : "Could not generate studio packshot.",
        "error",
      );
    } finally {
      setGeneratingPackshot(false);
    }
  };

  const handleRevertPackshot = async () => {
    if (!packshotResult?.productId || revertingPackshot) return;
    setRevertingPackshot(true);
    try {
      const res = await revertSkuStudioPackshot({
        tenantId,
        productId: packshotResult.productId,
        previousBlobName: packshotResult.previousBlobName,
      });
      setPackshotResult(null);
      setCompareBeforeUrl(null);
      showAlert(
        `Restored previous SKU photo for ${res.productName}.`,
        "success",
      );
      onAssetUpdated();
    } catch (err) {
      showAlert(
        err instanceof Error
          ? err.message
          : "Could not restore previous SKU photo.",
        "error",
      );
    } finally {
      setRevertingPackshot(false);
    }
  };

  const polishableSkus = useMemo(
    () => activeSkus.filter((s) => Boolean(s.imageUrl)),
    [activeSkus],
  );

  const handlePolishAllSkus = async () => {
    if (!status?.available || batchRunning || polishableSkus.length === 0) {
      return;
    }
    batchStopRef.current = false;
    setBatchRunning(true);
    const initial: BatchSkuItem[] = polishableSkus.map((s) => ({
      id: s.id,
      name: s.name,
      status: "queued",
    }));
    setBatchItems(initial);

    let doneCount = 0;
    let haltedReason = "";
    for (let i = 0; i < polishableSkus.length; i += 1) {
      const sku = polishableSkus[i];
      if (batchStopRef.current) {
        setBatchItems((prev) =>
          prev.map((item, idx) =>
            idx >= i ? { ...item, status: "stopped" } : item,
          ),
        );
        break;
      }
      setBatchItems((prev) =>
        prev.map((item, idx) =>
          idx === i ? { ...item, status: "running" } : item,
        ),
      );
      try {
        await generateSkuStudioPackshot({
          tenantId,
          productId: sku.id,
          styleNotes,
        });
        doneCount += 1;
        setBatchItems((prev) =>
          prev.map((item, idx) =>
            idx === i ? { ...item, status: "done" } : item,
          ),
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Studio packshot failed.";
        setBatchItems((prev) =>
          prev.map((item, idx) =>
            idx === i ? { ...item, status: "error", error: msg } : item,
          ),
        );
        const low = msg.toLowerCase();
        if (low.includes("cap") || low.includes("limit") || low.includes("429")) {
          haltedReason = msg;
          setBatchItems((prev) =>
            prev.map((item, idx) =>
              idx > i ? { ...item, status: "stopped" } : item,
            ),
          );
          break;
        }
      }
    }

    setBatchRunning(false);
    if (doneCount > 0) {
      onAssetUpdated();
      showAlert(
        haltedReason
          ? `Polished ${doneCount} SKU${doneCount === 1 ? "" : "s"} before pausing: ${haltedReason}`
          : `Polished ${doneCount} of ${polishableSkus.length} SKU packshot${polishableSkus.length === 1 ? "" : "s"} in Brand Kit.`,
        haltedReason ? "warning" : "success",
      );
    } else if (haltedReason) {
      showAlert(haltedReason, "error");
    }
  };

  const canGenerateCover = Boolean(status?.available) && !generatingCover;

  const handleGeneratePitchCover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canGenerateCover) return;
    setGeneratingCover(true);
    try {
      const res = await generatePitchCoverBanner({
        tenantId,
        coverStyle,
        coverNotes,
      });
      setCoverResult(res);
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              pitchCoverImageUrl: res.imageUrl,
              pitchCoverNote: res.note,
            }
          : prev,
      );
      showAlert(
        "Published 16:9 Buyer Proof Pack cover banner across shared Buyer Pitch Decks.",
        "success",
      );
      onAssetUpdated();
    } catch (err) {
      showAlert(
        err instanceof Error
          ? err.message
          : "Could not generate Buyer Proof Pack cover.",
        "error",
      );
    } finally {
      setGeneratingCover(false);
    }
  };

  const handleCopyCoverUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCoverUrl(true);
      window.setTimeout(() => setCopiedCoverUrl(false), 1800);
    } catch {
      /* clipboard blocked */
    }
  };

  const canGenerateShelf = Boolean(status?.available) && !generatingShelf;

  const handleGenerateShelfConcept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canGenerateShelf) return;
    setGeneratingShelf(true);
    try {
      const res = await generateRetailShelfConcept({
        tenantId,
        retailFormat: shelfFormat,
        targetRetailer,
        conceptNotes: shelfNotes,
      });
      setShelfResult(res);
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              shelfConceptImageUrl: res.imageUrl,
              shelfConceptNote: res.note,
              shelfConceptFormat: res.retailFormat ?? shelfFormat,
            }
          : prev,
      );
      showAlert(
        "Generated 16:9 retailer shelf placement concept and saved it to your Brand Visual Pack.",
        "success",
      );
      onAssetUpdated();
    } catch (err) {
      showAlert(
        err instanceof Error
          ? err.message
          : "Could not generate retailer shelf placement concept.",
        "error",
      );
    } finally {
      setGeneratingShelf(false);
    }
  };

  const handleCopyShelfUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShelfUrl(true);
      window.setTimeout(() => setCopiedShelfUrl(false), 1800);
    } catch {
      /* clipboard blocked */
    }
  };

  const canGenerateSetup = Boolean(status?.available) && !generatingSetup;

  const handleGenerateIdealSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canGenerateSetup) return;
    setGeneratingSetup(true);
    try {
      const res = await generateIdealTastingSetup({
        tenantId,
        setupNotes,
        tableStyle,
      });
      setSetupResult(res);
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              idealSetupImageUrl: res.imageUrl,
              idealSetupNote: res.note,
            }
          : prev,
      );
      showAlert(
        "Published Ideal Tasting Table Setup reference card to Brand Kit, Check-In & Training Hub.",
        "success",
      );
      onAssetUpdated();
    } catch (err) {
      showAlert(
        err instanceof Error
          ? err.message
          : "Could not generate Ideal Tasting Table Setup.",
        "error",
      );
    } finally {
      setGeneratingSetup(false);
    }
  };

  const currentIdealSetupUrl =
    setupResult?.imageUrl ?? status?.idealSetupImageUrl ?? null;
  const currentIdealSetupNote =
    setupResult?.note ?? status?.idealSetupNote ?? "";
  const currentPitchCoverUrl =
    coverResult?.imageUrl ?? status?.pitchCoverImageUrl ?? null;
  const currentPitchCoverNote =
    coverResult?.note ?? status?.pitchCoverNote ?? "";
  const currentShelfConceptUrl =
    shelfResult?.imageUrl ?? status?.shelfConceptImageUrl ?? null;
  const currentShelfConceptNote =
    shelfResult?.note ?? status?.shelfConceptNote ?? "";
  const skuWithPhotosCount = activeSkus.filter((s) => Boolean(s.imageUrl)).length;

  const visualPackEntries = useMemo(
    () =>
      collectBrandVisualPackEntries({
        tenantName,
        activeSkus,
        idealSetupImageUrl: currentIdealSetupUrl,
        pitchCoverImageUrl: currentPitchCoverUrl,
        shelfConceptImageUrl: currentShelfConceptUrl,
      }),
    [
      tenantName,
      activeSkus,
      currentIdealSetupUrl,
      currentPitchCoverUrl,
      currentShelfConceptUrl,
    ],
  );

  const handleDownloadVisualPack = async () => {
    if (packingZip || visualPackEntries.length === 0) return;
    setPackingZip(true);
    setZipProgress(`Packing 0/${visualPackEntries.length}…`);
    try {
      const res = await downloadBrandVisualPackZip(
        {
          tenantName,
          activeSkus,
          idealSetupImageUrl: currentIdealSetupUrl,
          pitchCoverImageUrl: currentPitchCoverUrl,
          shelfConceptImageUrl: currentShelfConceptUrl,
        },
        {
          onProgress: (completed, total) => {
            setZipProgress(`Packing ${completed}/${total}…`);
          },
        },
      );
      showAlert(
        res.skippedCount > 0
          ? `Downloaded ${res.filename} (${res.includedCount} assets packed, ${res.skippedCount} skipped).`
          : `Downloaded ${res.filename} with ${res.includedCount} brand visual${res.includedCount === 1 ? "" : "s"}.`,
        res.skippedCount > 0 ? "warning" : "success",
      );
    } catch (err) {
      showAlert(
        err instanceof Error
          ? err.message
          : "Could not download Brand Visual Pack.",
        "error",
      );
    } finally {
      setPackingZip(false);
      setZipProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Studio Readiness Header */}
      <div
        className="spark-card p-5 flex flex-wrap items-center justify-between gap-4"
        style={{ border: "1px solid var(--spark-border)" }}
      >
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Aperture size={16} strokeWidth={1.65} />
            <h2 className="text-base font-bold m-0">
              Brand Visual Studio
            </h2>
            {statusLoading ? (
              <span className="chip chip-sm chip-muted">Checking status…</span>
            ) : status?.available ? (
              <span className="chip chip-sm chip-lime">
                Ready · {status.model}
              </span>
            ) : status?.dailyCapExceeded ? (
              <span className="chip chip-sm chip-gold">Daily AI cap reached</span>
            ) : (
              <span className="chip chip-sm chip-gold">API key pending</span>
            )}
          </div>
          <p
            className="text-xs m-0 leading-relaxed"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Turn rough bottle/can phone photos into clean transparent studio
            packshots and generate a gold-standard Ideal Tasting Table Setup
            visual card for {tenantName}&apos;s field ambassadors.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="download-brand-visual-pack-btn"
            disabled={packingZip || visualPackEntries.length === 0}
            onClick={() => void handleDownloadVisualPack()}
            className="spark-btn-ghost px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            title={
              visualPackEntries.length > 0
                ? `Bundle ${visualPackEntries.length} brand visuals into an organized .zip archive`
                : "Add a SKU photo or generate a visual first"
            }
          >
            {packingZip ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                {zipProgress || "Packing .zip…"}
              </>
            ) : (
              <>
                <Download size={13} />
                Download Visual Pack (.zip)
                {visualPackEntries.length > 0 ? (
                  <span className="chip chip-sm chip-muted ml-0.5">
                    {visualPackEntries.length}
                  </span>
                ) : null}
              </>
            )}
          </button>
          {trainingUrl ? (
            <a
              href={trainingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="spark-btn-ghost px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 no-underline shrink-0"
            >
              Preview BA Training Hub
              <ExternalLink size={13} />
            </a>
          ) : null}
        </div>
      </div>

      {statusError || (status && !status.available) ? (
        <div
          className="rounded-xl p-4 flex items-start gap-3 text-xs"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text-secondary)",
          }}
        >
          <AlertTriangle
            size={16}
            className="shrink-0 mt-0.5"
            style={{ color: "var(--spark-text)" }}
          />
          <div className="space-y-1">
            <p className="font-semibold m-0" style={{ color: "var(--spark-text)" }}>
              {statusError
                ? "Visual Studio status check failed"
                : status?.dailyCapExceeded
                  ? "Daily AI spend cap reached"
                  : "Live generation waiting for OPENAI_API_KEY"}
            </p>
            <p className="m-0 leading-relaxed">
              {statusError ||
                status?.reason ||
                "Configure OPENAI_API_KEY on the Spark API service to unlock live 1-click studio packshots and tasting setup reference cards."}
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* TOOL 1: 1-Click SKU Studio Packshot */}
        <section className="spark-card p-6 lg:col-span-6 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Camera
                  size={17}
                  strokeWidth={1.85}
                  style={{ color: "var(--spark-text-secondary)" }}
                />
                <h3 className="text-base font-semibold m-0">
                  1-Click SKU Studio Packshot
                </h3>
              </div>
              <span className="chip chip-sm chip-muted">Transparent PNG</span>
            </div>
            <p
              className="text-xs m-0 leading-relaxed"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Upload a phone photo (or clean an existing SKU photo) to save a
              crisp cutout directly onto the product. Updates Brand Kit, SKU
              Scorecards, Store Dossiers, Buyer QBR Decks, and Training Hub.
            </p>
          </div>

          {activeSkus.length === 0 ? (
            <SparkEmptyState
              illustration="brand-setup"
              illustrationSize="sm"
              title="No active SKUs yet"
              body="Add at least one active SKU to your workspace first to generate transparent studio packshots."
            />
          ) : (
            <form onSubmit={(e) => void handleGeneratePackshot(e)} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="studio-sku-select"
                  className="block text-xs font-semibold"
                >
                  Target SKU
                </label>
                <select
                  id="studio-sku-select"
                  value={selectedSkuId}
                  onChange={(e) => {
                    setSelectedSkuId(e.target.value);
                    setPackshotResult(null);
                  }}
                  className="w-full rounded-xl px-3 py-2 text-sm"
                  style={FIELD_STYLE}
                >
                  {activeSkus.map((sku) => (
                    <option key={sku.id} value={sku.id}>
                      {sku.name}
                      {sku.category ? ` (${sku.category})` : ""}
                      {sku.imageUrl ? " · has photo" : " · needs photo"}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="studio-packshot-file"
                  className="block text-xs font-semibold"
                >
                  Source bottle / can photo
                </label>
                <input
                  ref={fileInputRef}
                  id="studio-packshot-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full rounded-xl p-4 text-left flex items-center justify-between gap-3 cursor-pointer transition hover:opacity-90"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px dashed var(--spark-border)",
                    color: "var(--spark-text)",
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Upload size={16} className="shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate m-0">
                        {pickedFile
                          ? pickedFile.name
                          : selectedSku?.imageUrl
                            ? "Upload a new photo (or leave empty to clean existing SKU image)"
                            : "Choose a phone photo of this bottle or can"}
                      </p>
                      <p
                        className="text-[11px] m-0 mt-0.5"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        JPG, PNG, or WebP · up to 10 MB
                      </p>
                    </div>
                  </div>
                  <span className="chip chip-sm chip-muted shrink-0">Browse</span>
                </button>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="studio-packshot-notes"
                  className="block text-xs font-semibold"
                >
                  Optional studio finish note
                </label>
                <input
                  id="studio-packshot-notes"
                  type="text"
                  maxLength={200}
                  value={styleNotes}
                  onChange={(e) => setStyleNotes(e.target.value)}
                  placeholder="e.g. Light chilled condensation droplets, crisp matte can finish"
                  className="w-full rounded-xl px-3 py-2 text-xs"
                  style={FIELD_STYLE}
                />
              </div>

              {/* Before / After Interactive Comparison Slider (when a packshot was just generated) */}
              {packshotResult?.imageUrl && compareBeforeUrl ? (
                <div
                  data-testid="studio-packshot-compare-slider"
                  className="rounded-xl p-3 space-y-2.5"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-ok-border)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="text-xs font-medium"
                      style={{ color: "var(--spark-ok-ink)" }}
                    >
                      Before / after studio comparison
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAlphaGrid((v) => !v)}
                        aria-pressed={showAlphaGrid}
                        className="spark-btn-ghost px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                      >
                        {showAlphaGrid ? "Studio mat" : "Alpha grid"}
                      </button>
                      {packshotResult.previousBlobName ? (
                        <button
                          type="button"
                          disabled={revertingPackshot}
                          onClick={() => void handleRevertPackshot()}
                          className="spark-btn-ghost px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw size={12} />
                          {revertingPackshot
                            ? "Reverting…"
                            : "Undo / Restore Previous"}
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <div
                    className="relative aspect-square w-full max-w-[340px] mx-auto rounded-lg overflow-hidden select-none"
                    style={{
                      ...(showAlphaGrid ? ALPHA_GRID_BG : STUDIO_MAT_BG),
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    {/* After (Generated Cutout) */}
                    <img
                      src={packshotResult.imageUrl}
                      alt={`${packshotResult.productName} studio cutout`}
                      className="w-full h-full object-contain p-3"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                    {/* Before (Original Photo) clipped by slider */}
                    <div
                      className="absolute inset-0 overflow-hidden"
                      style={{
                        clipPath: `inset(0 ${100 - compareSplitPct}% 0 0)`,
                        background: "var(--spark-surface)",
                      }}
                    >
                      <img
                        src={compareBeforeUrl}
                        alt={`${packshotResult.productName} original photo`}
                        className="w-full h-full object-contain p-3"
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                      />
                    </div>
                    {/* Split Line */}
                    <div
                      aria-hidden
                      className="absolute top-0 bottom-0 w-0.5 pointer-events-none"
                      style={{
                        left: `${compareSplitPct}%`,
                        background: "var(--spark-text)",
                      }}
                    />
                    <span
                      className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[11px] font-semibold"
                      style={{
                        background: "rgba(20,22,15,0.75)",
                        color: "#ffffff",
                      }}
                    >
                      Before
                    </span>
                    <span
                      className="absolute top-2 right-2 px-2 py-0.5 rounded-md text-[11px] font-semibold"
                      style={{
                        background: "rgba(20,22,15,0.75)",
                        color: "#ffffff",
                      }}
                    >
                      Studio Cutout
                    </span>
                  </div>
                  <label className="block space-y-1">
                    <span
                      className="sr-only"
                    >
                      Drag to compare original SKU photo and generated studio packshot
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={compareSplitPct}
                      onChange={(e) => setCompareSplitPct(Number(e.target.value))}
                      aria-label="Compare before and after SKU packshot"
                      className="w-full cursor-ew-resize"
                    />
                  </label>
                </div>
              ) : (pickedPreviewUrl || selectedSku?.imageUrl || packshotResult?.imageUrl) ? (
                <div className="grid grid-cols-2 gap-3">
                  <div
                    className="rounded-xl p-3 space-y-1.5"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <span
                      className="block text-[11px] font-medium"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {pickedPreviewUrl ? "Uploaded source" : "Current SKU photo"}
                    </span>
                    <div
                      className="aspect-square rounded-lg overflow-hidden flex items-center justify-center p-2"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      {pickedPreviewUrl ? (
                        <img
                          src={pickedPreviewUrl}
                          alt="Uploaded source preview"
                          className="w-full h-full object-contain"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ) : selectedSku?.imageUrl ? (
                        <SparkThumb
                          sources={[
                            directThumbUrl(selectedSku.imageUrl, 400),
                            selectedSku.imageUrl,
                          ]}
                          alt={selectedSku.name}
                          unavailableLabel="SKU"
                        />
                      ) : (
                        <span
                          className="text-xs"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          No image yet
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    className="rounded-xl p-3 space-y-1.5"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: packshotResult?.imageUrl
                        ? "1px solid var(--spark-ok-border)"
                        : "1px solid var(--spark-border)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-[11px] font-medium"
                        style={{
                          color: packshotResult?.imageUrl
                            ? "var(--spark-ok-ink)"
                            : "var(--spark-text-meta)",
                        }}
                      >
                        {packshotResult?.imageUrl
                          ? "Saved studio packshot"
                          : "Transparent cutout"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAlphaGrid((v) => !v)}
                        aria-pressed={showAlphaGrid}
                        className="text-[11px] font-medium underline underline-offset-2 cursor-pointer bg-transparent border-0 p-0"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {showAlphaGrid ? "Studio mat" : "Alpha grid"}
                      </button>
                    </div>
                    <div
                      className="relative aspect-square rounded-lg overflow-hidden flex items-center justify-center"
                      style={{
                        ...(showAlphaGrid ? ALPHA_GRID_BG : STUDIO_MAT_BG),
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      {packshotResult?.imageUrl ? (
                        <img
                          src={packshotResult.imageUrl}
                          alt={`${packshotResult.productName} studio packshot`}
                          className="w-full h-full object-contain p-2"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ) : (
                        <>
                          <img
                            src={SPARK_STUDIO_SPECIMENS["tasting-table"].src}
                            width={SPARK_STUDIO_SPECIMENS["tasting-table"].intrinsicWidth}
                            height={SPARK_STUDIO_SPECIMENS["tasting-table"].intrinsicHeight}
                            alt="Example studio packshot specimen"
                            loading="lazy"
                            decoding="async"
                            data-studio-specimen="tasting-table"
                            className="w-full h-full object-cover object-[50%_58%] opacity-90"
                          />
                          <span
                            className="absolute top-2 left-2 px-2 py-0.5 rounded-full mono text-[11px] font-semibold uppercase tracking-[0.12em] bg-[rgba(10,13,9,0.78)] text-white"
                            style={{ border: "1px solid rgba(255,255,255,0.18)" }}
                          >
                            Example specimen
                          </span>
                          <span className="absolute bottom-2 left-2 right-2 px-2 py-1 rounded-md text-[11px] leading-tight bg-[rgba(10,13,9,0.78)] text-white">
                            640×640 RGBA cutout saves straight onto the SKU
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <StudioSpecimenPlate
                  specimen="tasting-table"
                  aspectClass="aspect-[4/3]"
                  objectPosition="object-[50%_58%]"
                  figLabel="Example specimen · Transparent SKU Cutout Preview"
                  caption="Upload a phone photo above to replace this illustrative example with a clean 640×640 RGBA packshot for your SKU."
                  alt="Example SKU studio packshot output specimen"
                  compact
                />
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="submit"
                  disabled={!canGeneratePackshot || batchRunning}
                  className="spark-btn-primary px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {generatingPackshot ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      Generating Studio Packshot…
                    </>
                  ) : (
                    <>
                      <Aperture size={14} strokeWidth={1.65} />
                      {pickedFile
                        ? "Generate & Save Studio Packshot"
                        : "Clean Existing Photo into Packshot"}
                    </>
                  )}
                </button>
                {packshotResult?.ok ? (
                  <span
                    className="inline-flex items-center gap-1 text-xs font-semibold"
                    style={{ color: "var(--spark-ok-ink)" }}
                  >
                    <CheckCircle2 size={14} />
                    Live on Brand Kit &amp; Decks
                  </span>
                ) : null}
              </div>

              {/* 1-Click Batch "Polish All SKUs" Runner */}
              {polishableSkus.length >= 2 ? (
                <div
                  data-testid="studio-batch-polish-panel"
                  className="rounded-xl p-3.5 space-y-2.5"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Layers size={14} style={{ color: "var(--spark-text-secondary)" }} />
                      <span className="text-xs font-semibold">
                        Batch Polish All SKUs ({polishableSkus.length} with photos)
                      </span>
                    </div>
                    {batchRunning ? (
                      <button
                        type="button"
                        onClick={() => {
                          batchStopRef.current = true;
                        }}
                        className="spark-btn-ghost px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Square size={11} />
                        Stop after current
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!status?.available || generatingPackshot}
                        onClick={() => void handlePolishAllSkus()}
                        className="spark-btn-ghost px-3 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Layers size={12} strokeWidth={1.65} />
                        Polish All {polishableSkus.length} SKUs
                      </button>
                    )}
                  </div>
                  <p
                    className="text-[11px] m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Runs sequentially with automatic daily budget protection and per-SKU undo history.
                  </p>
                  {batchItems.length > 0 ? (
                    <div className="space-y-1.5 pt-1">
                      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--spark-surface)" }}>
                        <div
                          className="h-full rounded-full transition-[width,background-color]"
                          style={{
                            width: `${Math.round(
                              (batchItems.filter((b) => b.status === "done" || b.status === "error").length /
                                batchItems.length) *
                                100,
                            )}%`,
                            background: "var(--spark-lime)",
                          }}
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {batchItems.map((item) => (
                          <span
                            key={item.id}
                            className={`chip chip-sm ${
                              item.status === "done"
                                ? "chip-lime"
                                : item.status === "error"
                                  ? "chip-orange"
                                  : item.status === "running"
                                    ? "chip-sky"
                                    : "chip-muted"
                            }`}
                            title={item.error || undefined}
                          >
                            {item.status === "running" ? (
                              <Loader2
                                size={11}
                                className="inline-block mr-1 animate-spin"
                                aria-hidden="true"
                              />
                            ) : item.status === "done" ? (
                              "✓ "
                            ) : (
                              ""
                            )}
                            {item.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </form>
          )}
        </section>

        {/* TOOL 2: Ideal Tasting Table Setup Reference Card */}
        <section className="spark-card p-6 lg:col-span-6 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon
                  size={17}
                  strokeWidth={1.85}
                  style={{ color: "var(--spark-text-secondary)" }}
                />
                <h3 className="text-base font-semibold m-0">
                  Ideal Tasting Table Setup Card
                </h3>
              </div>
              <span className="chip chip-sm chip-muted">BA Visual Guide</span>
            </div>
            <p
              className="text-xs m-0 leading-relaxed"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Generate a brand-specific 4:3 merchandising reference photo using
              your active SKUs
              {skuWithPhotosCount > 0
                ? ` (${Math.min(4, skuWithPhotosCount)} SKU packshots referenced automatically)`
                : ""}
              {targetMsrp ? ` and $${targetMsrp.replace(/^\$/, "")} MSRP` : ""}.
              Publishes straight to your BA Training Hub &amp; Check-In Prep Kit.
            </p>
          </div>

          {currentIdealSetupUrl ? (
            <figure
              className="m-0 rounded-xl overflow-hidden"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div className="aspect-[4/3] w-full overflow-hidden editorial-photo-frame bg-spark-surface-2">
                <RecapPhotoImg
                  displayUrl={currentIdealSetupUrl}
                  rawUrl={currentIdealSetupUrl}
                  width={800}
                  alt={`Ideal Tasting Table Setup for ${tenantName}`}
                  className="w-full h-full"
                />
              </div>
              <figcaption className="p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex-1 min-w-[180px] space-y-0.5">
                  <span
                    className="block mono text-[11px] tab-num"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Fig. 01 · Tasting Table Blueprint
                  </span>
                  <p
                    className="text-xs m-0 leading-snug"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    {currentIdealSetupNote ||
                      "Active BA reference photo on Training Hub and walk-up Check-In."}
                  </p>
                </div>
                <span className="chip chip-sm chip-lime shrink-0">
                  Live on Training Hub
                </span>
              </figcaption>
            </figure>
          ) : (
            <StudioSpecimenPlate
              specimen="tasting-table"
              aspectClass="aspect-[4/3]"
              figLabel="Example specimen · Ideal Tasting Table Blueprint (4:3)"
              caption="Illustrative layout only — generate below to build a custom tasting table reference card with your brand's active SKUs."
              alt="Example specimen of an ideal tasting table setup reference card"
            />
          )}

          <form onSubmit={(e) => void handleGenerateIdealSetup(e)} className="space-y-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="studio-table-style"
                className="block text-xs font-semibold"
              >
                Store environment &amp; table aesthetic
              </label>
              <select
                id="studio-table-style"
                value={tableStyle}
                onChange={(e) => setTableStyle(e.target.value)}
                className="w-full rounded-xl px-3 py-2 text-xs"
                style={FIELD_STYLE}
              >
                {TABLE_STYLE_PRESETS.map((preset) => (
                  <option key={preset.value} value={preset.value}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="studio-setup-notes"
                className="block text-xs font-semibold"
              >
                Merchandising &amp; signage checklist notes
              </label>
              <textarea
                id="studio-setup-notes"
                rows={3}
                maxLength={280}
                value={setupNotes}
                onChange={(e) => setSetupNotes(e.target.value)}
                placeholder="e.g. Keep 6 cans chilled in stainless ice bucket on right, 3 hero SKUs lined up front-center, tasting cups on neat tray, small promo tent card on left."
                className="w-full rounded-xl px-3 py-2 text-xs resize-y"
                style={FIELD_STYLE}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="submit"
                disabled={!canGenerateSetup}
                className="spark-btn-primary px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {generatingSetup ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Generating Table Setup Card…
                  </>
                ) : currentIdealSetupUrl ? (
                  <>
                    <RefreshCw size={14} />
                    Regenerate Setup Reference Card
                  </>
                ) : (
                  <>
                    <Frame size={14} strokeWidth={1.65} />
                    Generate Ideal Setup Reference Card
                  </>
                )}
              </button>
              {setupResult?.ok ? (
                <span
                  className="inline-flex items-center gap-1 text-xs font-semibold"
                  style={{ color: "var(--spark-ok-ink)" }}
                >
                  <CheckCircle2 size={14} />
                  {setupResult.skuCountReferenced > 0
                    ? `Referenced ${setupResult.skuCountReferenced} SKU photo${setupResult.skuCountReferenced === 1 ? "" : "s"}`
                    : "Published to Training Hub & Check-In"}
                </span>
              ) : null}
            </div>
          </form>
        </section>

        {/* TOOL 3: Buyer Proof Pack / Pitch Deck Editorial Hero Cover (16:9) */}
        <section
          data-testid="studio-pitch-cover-card"
          className="spark-card p-6 lg:col-span-12 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2">
                <Presentation
                  size={17}
                  strokeWidth={1.85}
                  style={{ color: "var(--spark-text-secondary)" }}
                />
                <h3 className="text-base font-semibold m-0">
                  Buyer Proof Pack &amp; Pitch Cover Banner
                </h3>
              </div>
              <p
                className="text-xs m-0 leading-relaxed"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Generate a 16:9 widescreen editorial hero visual featuring{" "}
                {tenantName}&apos;s real studio SKU packshots
                {skuWithPhotosCount > 0
                  ? ` (auto-referencing up to ${Math.min(4, skuWithPhotosCount)} active SKUs)`
                  : ""}
                . Automatically appears at the top of shared Retail Buyer Pitch Decks.
              </p>
            </div>
            <span className="chip chip-sm chip-muted">16:9 Buyer Deck Hero</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7">
              {currentPitchCoverUrl ? (
                <figure
                  className="m-0 rounded-xl overflow-hidden"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <div className="aspect-[16/9] w-full overflow-hidden editorial-photo-frame bg-spark-surface-2">
                    <RecapPhotoImg
                      displayUrl={currentPitchCoverUrl}
                      rawUrl={currentPitchCoverUrl}
                      width={800}
                      alt={`${tenantName} buyer proof pack cover`}
                      className="w-full h-full"
                    />
                  </div>
                  <figcaption className="p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex-1 min-w-[180px] space-y-0.5">
                      <span
                        className="block mono text-[11px] tab-num"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        Fig. 02 · Buyer Cover Plate (16:9)
                      </span>
                      <p
                        className="text-xs m-0 leading-snug"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        {currentPitchCoverNote ||
                          "Active 16:9 editorial hero cover on shared Buyer Pitch Decks."}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyCoverUrl(currentPitchCoverUrl)}
                        className="spark-btn-ghost px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy size={12} />
                        {copiedCoverUrl ? "Copied URL" : "Copy URL"}
                      </button>
                      <span className="chip chip-sm chip-lime">
                        Live on Buyer Decks
                      </span>
                    </div>
                  </figcaption>
                </figure>
              ) : (
                <StudioSpecimenPlate
                  specimen="tasting-table"
                  aspectClass="aspect-[16/9]"
                  objectPosition="object-[50%_42%]"
                  figLabel="Example specimen · Buyer Cover Plate (16:9)"
                  caption="Illustrative editorial framing — generate a bespoke 16:9 hero banner showcasing your brand's real cans or bottles for shared retail buyer pitch decks."
                  alt="Example specimen of a 16:9 buyer proof pack cover banner"
                />
              )}
            </div>

            <form
              onSubmit={(e) => void handleGeneratePitchCover(e)}
              className="lg:col-span-5 space-y-3.5"
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="studio-cover-style"
                  className="block text-xs font-semibold"
                >
                  Editorial cover aesthetic
                </label>
                <select
                  id="studio-cover-style"
                  value={coverStyle}
                  onChange={(e) => setCoverStyle(e.target.value)}
                  className="w-full rounded-xl px-3 py-2 text-xs"
                  style={FIELD_STYLE}
                >
                  {PITCH_COVER_STYLE_PRESETS.map((preset) => (
                    <option key={preset.value} value={preset.value}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="studio-cover-notes"
                  className="block text-xs font-semibold"
                >
                  Optional creative direction notes
                </label>
                <textarea
                  id="studio-cover-notes"
                  rows={3}
                  maxLength={280}
                  value={coverNotes}
                  onChange={(e) => setCoverNotes(e.target.value)}
                  placeholder="e.g. Chilled citrus garnish accents, warm natural morning sunlight, clean matte travertine pedestal."
                  className="w-full rounded-xl px-3 py-2 text-xs resize-y"
                  style={FIELD_STYLE}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="submit"
                  disabled={!canGenerateCover}
                  className="spark-btn-primary px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {generatingCover ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      Generating Buyer Cover…
                    </>
                  ) : currentPitchCoverUrl ? (
                    <>
                      <RefreshCw size={14} />
                      Regenerate 16:9 Pitch Cover
                    </>
                  ) : (
                    <>
                      <Frame size={14} strokeWidth={1.65} />
                      Generate 16:9 Buyer Pitch Cover
                    </>
                  )}
                </button>
                {coverResult?.ok ? (
                  <span
                    className="inline-flex items-center gap-1 text-xs font-semibold"
                    style={{ color: "var(--spark-ok-ink)" }}
                  >
                    <CheckCircle2 size={14} />
                    {coverResult.skuCountReferenced > 0
                      ? `Referenced ${coverResult.skuCountReferenced} SKU photo${coverResult.skuCountReferenced === 1 ? "" : "s"}`
                      : "Published to Buyer Decks"}
                  </span>
                ) : null}
              </div>
            </form>
          </div>
        </section>

        {/* TOOL 4: Retailer Endcap / Cold-Box Shelf Concept Visualizer (16:9) */}
        <section
          data-testid="studio-shelf-concept-card"
          className="spark-card p-6 lg:col-span-12 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2">
                <Store
                  size={17}
                  strokeWidth={1.85}
                  style={{ color: "var(--spark-text-secondary)" }}
                />
                <h3 className="text-base font-semibold m-0">
                  Retailer Endcap &amp; Cold-Box Concept Visualizer
                </h3>
              </div>
              <p
                className="text-xs m-0 leading-relaxed"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Show retail buyers exactly how {tenantName}&apos;s brand block
                will look stocked on their shelves or cold boxes
                {skuWithPhotosCount > 0
                  ? ` (auto-referencing up to ${Math.min(4, skuWithPhotosCount)} real SKU packshots)`
                  : ""}
                {targetMsrp ? ` with a $${targetMsrp.replace(/^\$/, "")} shelf tag` : ""}
                . Saves straight into your downloadable Brand Visual Pack.
              </p>
            </div>
            <span className="chip chip-sm chip-muted">
              16:9 Line-Review Concept
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7">
              {currentShelfConceptUrl ? (
                <figure
                  className="m-0 rounded-xl overflow-hidden"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <div className="aspect-[16/9] w-full overflow-hidden editorial-photo-frame bg-spark-surface-2">
                    <RecapPhotoImg
                      displayUrl={currentShelfConceptUrl}
                      rawUrl={currentShelfConceptUrl}
                      width={800}
                      alt={`${tenantName} retailer shelf placement concept`}
                      className="w-full h-full"
                    />
                  </div>
                  <figcaption className="p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex-1 min-w-[180px] space-y-0.5">
                      <span
                        className="block mono text-[11px] tab-num"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        Fig. 03 · Retail Fixture Schematic (16:9)
                      </span>
                      <p
                        className="text-xs m-0 leading-snug"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        {currentShelfConceptNote ||
                          "Active 16:9 retail shelf placement concept saved to your Brand Visual Pack."}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyShelfUrl(currentShelfConceptUrl)}
                        className="spark-btn-ghost px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy size={12} />
                        {copiedShelfUrl ? "Copied URL" : "Copy URL"}
                      </button>
                      <span className="chip chip-sm chip-lime">
                        Live in Visual Pack
                      </span>
                    </div>
                  </figcaption>
                </figure>
              ) : (
                <StudioSpecimenPlate
                  specimen="shelf-concept"
                  aspectClass="aspect-[16/9]"
                  figLabel="Example specimen · Retail Fixture Schematic (16:9)"
                  caption="Illustrative cold-box mockup — generate below to render a bespoke 16:9 shelf placement concept featuring your brand's real SKU labels."
                  alt="Example specimen of a 16:9 retailer cold-box shelf placement concept"
                />
              )}
            </div>

            <form
              onSubmit={(e) => void handleGenerateShelfConcept(e)}
              className="lg:col-span-5 space-y-3.5"
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="studio-shelf-format"
                  className="block text-xs font-semibold"
                >
                  Retail fixture &amp; placement format
                </label>
                <select
                  id="studio-shelf-format"
                  value={shelfFormat}
                  onChange={(e) => setShelfFormat(e.target.value)}
                  className="w-full rounded-xl px-3 py-2 text-xs"
                  style={FIELD_STYLE}
                >
                  {SHELF_CONCEPT_FORMAT_PRESETS.map((preset) => (
                    <option key={preset.value} value={preset.value}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="studio-shelf-retailer"
                  className="block text-xs font-semibold"
                >
                  Optional target retailer aesthetic
                </label>
                <input
                  id="studio-shelf-retailer"
                  type="text"
                  maxLength={80}
                  value={targetRetailer}
                  onChange={(e) => setTargetRetailer(e.target.value)}
                  placeholder="e.g. Sprouts, Erewhon, Whole Foods, Total Wine"
                  className="w-full rounded-xl px-3 py-2 text-xs"
                  style={FIELD_STYLE}
                />
                <p
                  className="text-[11px] m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Guides fixture materials and lighting only — never prints
                  third-party store logos.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="studio-shelf-notes"
                  className="block text-xs font-semibold"
                >
                  Optional merchandising direction
                </label>
                <textarea
                  id="studio-shelf-notes"
                  rows={3}
                  maxLength={280}
                  value={shelfNotes}
                  onChange={(e) => setShelfNotes(e.target.value)}
                  placeholder="e.g. 4 facings per flavor at eye level, clean chilled glass doors, subtle promo neck-hanger callout."
                  className="w-full rounded-xl px-3 py-2 text-xs resize-y"
                  style={FIELD_STYLE}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="submit"
                  disabled={!canGenerateShelf}
                  className="spark-btn-primary px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {generatingShelf ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      Generating Shelf Concept…
                    </>
                  ) : currentShelfConceptUrl ? (
                    <>
                      <RefreshCw size={14} />
                      Regenerate 16:9 Shelf Concept
                    </>
                  ) : (
                    <>
                      <Frame size={14} strokeWidth={1.65} />
                      Generate 16:9 Shelf Concept
                    </>
                  )}
                </button>
                {shelfResult?.ok ? (
                  <span
                    className="inline-flex items-center gap-1 text-xs font-semibold"
                    style={{ color: "var(--spark-ok-ink)" }}
                  >
                    <CheckCircle2 size={14} />
                    {shelfResult.skuCountReferenced > 0
                      ? `Referenced ${shelfResult.skuCountReferenced} SKU photo${shelfResult.skuCountReferenced === 1 ? "" : "s"}`
                      : "Saved to Brand Visual Pack"}
                  </span>
                ) : null}
              </div>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
};

export default BrandKitStudioPanel;
