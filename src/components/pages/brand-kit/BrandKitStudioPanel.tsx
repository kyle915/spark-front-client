import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Sparkles,
  Upload,
} from "lucide-react";
import { useAlertStore } from "@/store/alertStore";
import SparkThumb from "@/shared/SparkThumb";
import { directThumbUrl } from "@/utils/thumb";
import {
  fetchBrandKitStudioStatus,
  generateIdealTastingSetup,
  generateSkuStudioPackshot,
  type BrandKitStudioStatus,
  type IdealTastingSetupResult,
  type SkuPackshotResult,
} from "./brandKitStudioClient";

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

const TABLE_STYLE_PRESETS = [
  "Upscale specialty grocery aisle (warm natural light, matte charcoal cloth)",
  "Neighborhood wine & craft beverage shop (wood accents, stainless ice bucket)",
  "Club store endcap demo station (crisp white cloth, high-visibility stack)",
  "Outdoor farmer's market / festival tasting booth (bright daylight, chilled cooler)",
] as const;

const FIELD_STYLE: React.CSSProperties = {
  background: "var(--spark-field-bg, var(--spark-surface))",
  border: "1px solid var(--spark-border)",
  color: "var(--spark-text)",
};

const CHECKER_BG: React.CSSProperties = {
  backgroundImage:
    "linear-gradient(45deg, rgba(128,128,128,0.12) 25%, transparent 25%), linear-gradient(-45deg, rgba(128,128,128,0.12) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(128,128,128,0.12) 75%), linear-gradient(-45deg, transparent 75%, rgba(128,128,128,0.12) 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0",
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
  const [packshotResult, setPackshotResult] =
    useState<SkuPackshotResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Tool 2: Ideal Tasting Table Setup Reference Card
  const [tableStyle, setTableStyle] = useState<string>(TABLE_STYLE_PRESETS[0]);
  const [setupNotes, setSetupNotes] = useState("");
  const [generatingSetup, setGeneratingSetup] = useState(false);
  const [setupResult, setSetupResult] =
    useState<IdealTastingSetupResult | null>(null);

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
    setGeneratingPackshot(true);
    try {
      const res = await generateSkuStudioPackshot({
        tenantId,
        productId: selectedSku.id,
        file: pickedFile,
        styleNotes,
      });
      setPackshotResult(res);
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
  const skuWithPhotosCount = activeSkus.filter((s) => Boolean(s.imageUrl)).length;

  return (
    <div className="space-y-6">
      {/* Studio Readiness Header */}
      <div
        className="spark-card p-5 flex flex-wrap items-center justify-between gap-4"
        style={{ border: "1px solid var(--spark-border)" }}
      >
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Sparkles size={16} strokeWidth={2} />
            <h2 className="text-base font-bold m-0">
              Brand Visual Studio · Nano Banana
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
                  : "Live generation waiting for GEMINI_API_KEY"}
            </p>
            <p className="m-0 leading-relaxed">
              {statusError ||
                status?.reason ||
                "Set GEMINI_API_KEY on the Spark API service to unlock live 1-click studio packshots and tasting setup reference cards."}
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
            <p
              className="text-sm rounded-xl p-4"
              style={{
                background: "var(--spark-surface-2)",
                color: "var(--spark-text-meta)",
              }}
            >
              Add at least one active SKU to your workspace first to generate
              studio packshots.
            </p>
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

              {/* Before / Current & Generated Result Preview */}
              {(pickedPreviewUrl || selectedSku?.imageUrl || packshotResult?.imageUrl) ? (
                <div className="grid grid-cols-2 gap-3">
                  <div
                    className="rounded-xl p-3 space-y-1.5"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <span
                      className="block text-[10px] font-semibold uppercase tracking-wider mono"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {pickedPreviewUrl ? "Uploaded Source" : "Current SKU Image"}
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
                    <span
                      className="block text-[10px] font-semibold uppercase tracking-wider mono"
                      style={{
                        color: packshotResult?.imageUrl
                          ? "var(--spark-ok-ink)"
                          : "var(--spark-text-meta)",
                      }}
                    >
                      {packshotResult?.imageUrl
                        ? "Saved Studio Packshot"
                        : "Transparent Cutout"}
                    </span>
                    <div
                      className="aspect-square rounded-lg overflow-hidden flex items-center justify-center p-2"
                      style={{
                        ...CHECKER_BG,
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      {packshotResult?.imageUrl ? (
                        <img
                          src={packshotResult.imageUrl}
                          alt={`${packshotResult.productName} studio packshot`}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span
                          className="text-xs text-center px-2"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          640×640 RGBA cutout saves straight onto the SKU
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="submit"
                  disabled={!canGeneratePackshot}
                  className="spark-btn-primary px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {generatingPackshot ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      Generating Studio Packshot…
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} />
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
            <div
              className="rounded-xl overflow-hidden"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-black/5">
                <img
                  src={currentIdealSetupUrl}
                  alt={`Ideal Tasting Table Setup for ${tenantName}`}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-3 flex flex-wrap items-center justify-between gap-2">
                <p
                  className="text-xs m-0 leading-snug flex-1 min-w-[180px]"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  {currentIdealSetupNote ||
                    "Active BA reference photo on Training Hub and walk-up Check-In."}
                </p>
                <span className="chip chip-sm chip-lime shrink-0">
                  Live on Training Hub
                </span>
              </div>
            </div>
          ) : (
            <div
              className="rounded-xl p-5 text-center space-y-1.5"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px dashed var(--spark-border)",
              }}
            >
              <p className="text-xs font-semibold m-0">
                No Ideal Tasting Table Setup photo published yet
              </p>
              <p
                className="text-[11px] m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Give ambassadors an exact visual blueprint for cloth, ice bucket,
                cup layout, and forward-facing SKU alignment before every shift.
              </p>
            </div>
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
                  <option key={preset} value={preset}>
                    {preset}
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
                    <Sparkles size={14} />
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
                    : "Published to Training Hub"}
                </span>
              ) : null}
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};

export default BrandKitStudioPanel;
