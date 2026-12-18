import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router";
import { toSafeExternalHref } from "@/utils/safeUrl";
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  PackageCheck,
  Truck,
  X,
} from "lucide-react";
import {
  inkAccentOnLight,
  inkOnAccent,
  safeButtonAccent,
} from "@/components/pages/checkin/checkinStyles";
import PublicDeadLink from "@/public/PublicDeadLink";
import { SparkIllustration } from "@/shared/SparkIllustration";
import {
  RECEIPT_UPLOAD_PREP,
  prepareImageForUpload,
  snapshotFileToMemory,
} from "@/utils/compressImageForUpload";

export interface CaseDropTrackingInfo {
  raw: string;
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
}

export interface CaseDropProofInfo {
  confirmedAt: string;
  recipientName: string;
  note: string;
  photoUrl: string | null;
}

export interface CaseDropPayload {
  brandName: string;
  brandPrimaryColor?: string | null;
  venueName: string;
  address: string;
  city: string;
  stateCode: string;
  casesCommitted: number;
  productNames: string[];
  onsitePoc: string;
  scheduledDate: string | null;
  statusSlug: string;
  alreadyConfirmed: boolean;
  tracking: CaseDropTrackingInfo | null;
  deliveryProof: CaseDropProofInfo | null;
}

const QUICK_NOTES = [
  "Received at front desk",
  "On display floor",
  "Stored in backroom cooler",
] as const;

function apiOrigin(): string {
  const graphql = import.meta.env.VITE_GRAPHQL_ENDPOINT as string | undefined;
  if (!graphql) return "";
  try {
    return new URL(graphql).origin;
  } catch {
    return "";
  }
}

export const CaseDropCardView: React.FC<{
  info: CaseDropPayload;
  recipientName: string;
  note: string;
  photoPreviewUrl: string | null;
  preparingPhoto?: boolean;
  busy: boolean;
  error: string | null;
  onRecipientChange: (v: string) => void;
  onNoteChange: (v: string) => void;
  onPickPhoto: (file: File | null) => void;
  onRemovePhoto?: () => void;
  onConfirm: () => void;
}> = ({
  info,
  recipientName,
  note,
  photoPreviewUrl,
  preparingPhoto = false,
  busy,
  error,
  onRecipientChange,
  onNoteChange,
  onPickPhoto,
  onRemovePhoto,
  onConfirm,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const rawBrandColor = info.brandPrimaryColor || "#2b4c08";
  const ctaBg = safeButtonAccent(rawBrandColor);
  const ctaInk = inkOnAccent(ctaBg);
  const eyebrowInk = inkAccentOnLight(rawBrandColor);
  const handleRemovePhoto = () => {
    if (cameraInputRef.current) cameraInputRef.current.value = "";
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (onRemovePhoto) onRemovePhoto();
    else onPickPhoto(null);
  };
  const locationLine = [info.address, [info.city, info.stateCode].filter(Boolean).join(", ")]
    .filter(Boolean)
    .join(" · ");
  const confirmedPhoto = photoPreviewUrl || info.deliveryProof?.photoUrl || null;

  return (
    <main
      data-theme="spark-v2"
      data-spark-mode="light"
      className="min-h-[100dvh] flex items-start justify-center px-4 py-8 sm:py-12"
      style={{ background: "#f6f6f2", color: "#14160f", colorScheme: "light" }}
    >
      <div
        data-testid="public-case-drop-card"
        className="w-full max-w-md rounded-2xl overflow-hidden shadow-sm"
        style={{
          background: "#ffffff",
          border: "1px solid #e2e4d8",
        }}
      >
        <div
          className="px-5 py-4 flex items-center justify-between gap-3"
          style={{
            borderBottom: "1px solid #e2e4d8",
            background: "#f5f6f0",
          }}
        >
          <div className="space-y-1 min-w-0">
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.14em] m-0"
              style={{ color: eyebrowInk }}
            >
              {info.brandName || "Spark"} · Case Drop Delivery
            </p>
            <h1 className="text-xl font-bold leading-snug m-0">
              {info.venueName}
            </h1>
            {locationLine ? (
              <p className="text-xs flex items-start gap-1.5 m-0 pt-0.5" style={{ color: "#5c6154" }}>
                <MapPin size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
                <span>{locationLine}</span>
              </p>
            ) : null}
          </div>
          <SparkIllustration kind="channel-field" size="xs" className="shrink-0" />
        </div>

        <div className="p-5 space-y-4">
          {/* Shipment summary pills */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {info.casesCommitted > 0 ? (
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold"
                style={{ background: "#f2f4ec", color: "#14160f" }}
              >
                <PackageCheck size={13} aria-hidden="true" />
                {info.casesCommitted}{" "}
                {info.casesCommitted === 1 ? "case" : "cases"}
              </span>
            ) : null}
            {info.productNames.slice(0, 3).map((sku) => (
              <span
                key={sku}
                className="px-2.5 py-1 rounded-full font-medium"
                style={{
                  background: "#fafaf7",
                  border: "1px solid #e2e4d8",
                  color: "#43473c",
                }}
              >
                {sku}
              </span>
            ))}
            {info.tracking ? (
              toSafeExternalHref(info.tracking.trackingUrl) ? (
                <a
                  href={toSafeExternalHref(info.tracking.trackingUrl) ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold no-underline hover:underline"
                  style={{
                    background: "rgba(31, 95, 168, 0.1)",
                    color: "#1f5fa8",
                  }}
                >
                  <Truck size={12} aria-hidden="true" />
                  <span>
                    {info.tracking.carrier
                      ? `${info.tracking.carrier} tracking`
                      : info.tracking.raw}
                  </span>
                  <ExternalLink size={11} aria-hidden="true" />
                </a>
              ) : (
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium"
                  style={{
                    background: "rgba(31, 95, 168, 0.1)",
                    color: "#1f5fa8",
                  }}
                >
                  <Truck size={12} aria-hidden="true" />
                  {info.tracking.raw}
                </span>
              )
            ) : null}
          </div>

          {info.alreadyConfirmed ? (
            <div
              data-testid="case-drop-confirmed-banner"
              className="rounded-xl p-4 space-y-2"
              style={{
                background: "#ebf3e1",
                border: "1px solid rgba(43, 76, 8, 0.25)",
                color: "#2b4c08",
              }}
            >
              <div className="flex items-center gap-2 font-bold text-sm">
                <CheckCircle2 size={18} aria-hidden="true" />
                <span>Box received — delivery confirmed!</span>
              </div>
              {info.deliveryProof ? (
                <p className="text-xs m-0 leading-relaxed">
                  {[
                    info.deliveryProof.recipientName
                      ? `Signed by ${info.deliveryProof.recipientName}`
                      : null,
                    info.deliveryProof.note || null,
                    info.deliveryProof.confirmedAt
                      ? new Date(info.deliveryProof.confirmedAt).toLocaleString()
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              ) : null}
              {confirmedPhoto ? (
                <img
                  src={confirmedPhoto}
                  alt="Confirmed box delivery"
                  className="w-full max-h-56 object-cover rounded-lg mt-2"
                  style={{ border: "1px solid rgba(43, 76, 8, 0.2)" }}
                />
              ) : null}
            </div>
          ) : null}

          {/* Photo picker (works both before initial 1-tap confirm and to add a photo right after) */}
          <div className="space-y-2">
            <p className="text-xs font-semibold m-0" style={{ color: "#3f4438" }}>
              {info.alreadyConfirmed
                ? confirmedPhoto
                  ? "Update delivery photo (optional)"
                  : "Snap a quick box / shelf photo (optional)"
                : "Box / display photo (optional)"}
            </p>
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*,.heic,.heif"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0] ?? null;
                e.currentTarget.value = "";
                onPickPhoto(file);
              }}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.heic,.heif"
              className="hidden"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0] ?? null;
                e.currentTarget.value = "";
                onPickPhoto(file);
              }}
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy || preparingPhoto}
                onClick={() => cameraInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 min-h-[44px] py-2.5 px-3 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-55"
                style={{
                  background: "#f5f6f0",
                  border: "1px solid #d5d8cb",
                  color: "#14160f",
                }}
              >
                <Camera size={14} strokeWidth={1.75} aria-hidden="true" />
                Take photo
              </button>
              <button
                type="button"
                disabled={busy || preparingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 min-h-[44px] py-2.5 px-3 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-55"
                style={{
                  background: "#f5f6f0",
                  border: "1px solid #d5d8cb",
                  color: "#14160f",
                }}
              >
                <ImageIcon size={14} strokeWidth={1.75} aria-hidden="true" />
                Photo library
              </button>
            </div>
            {preparingPhoto ? (
              <p className="text-xs m-0" style={{ color: "#5c6154" }}>
                Preparing photo…
              </p>
            ) : null}
            {photoPreviewUrl ? (
              <div className="space-y-2">
                {!info.alreadyConfirmed ? (
                  <img
                    src={photoPreviewUrl}
                    alt="Selected box photo preview"
                    className="w-full max-h-52 object-cover rounded-xl"
                    style={{ border: "1px solid #e2e4d8" }}
                  />
                ) : null}
                <button
                  type="button"
                  data-testid="case-drop-remove-photo-btn"
                  disabled={busy || preparingPhoto}
                  onClick={handleRemovePhoto}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-55"
                  style={{
                    background: "#ffffff",
                    border: "1px solid rgba(185, 28, 28, 0.32)",
                    color: "#991b1b",
                  }}
                >
                  <X size={14} strokeWidth={1.75} aria-hidden="true" />
                  Remove photo
                </button>
              </div>
            ) : null}
          </div>

          {/* Optional recipient name + quick note */}
          <div className="space-y-2.5">
            <div>
              <label
                htmlFor="drop-recipient-name"
                className="block text-[11px] font-semibold uppercase tracking-[0.06em] mb-1"
                style={{ color: "#5c6154" }}
              >
                Your name (optional)
              </label>
              <input
                id="drop-recipient-name"
                type="text"
                value={recipientName}
                onChange={(e) => onRecipientChange(e.target.value)}
                placeholder={info.onsitePoc || "Store buyer or receiver name"}
                maxLength={120}
                className="w-full rounded-xl px-3 py-2.5 text-base"
                style={{
                  background: "#fafaf7",
                  border: "1px solid #d5d8cb",
                  color: "#14160f",
                }}
              />
            </div>

            <div>
              <label
                htmlFor="drop-note"
                className="block text-[11px] font-semibold uppercase tracking-[0.06em] mb-1"
                style={{ color: "#5c6154" }}
              >
                Quick note (optional)
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {QUICK_NOTES.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => onNoteChange(chip)}
                    className="min-h-[44px] px-3 py-2 rounded-full text-xs font-medium cursor-pointer"
                    style={{
                      background: note === chip ? "#ebf3e1" : "#f5f6f0",
                      border: "1px solid #d5d8cb",
                      color: "#2b4c08",
                    }}
                  >
                    {chip}
                  </button>
                ))}
              </div>
              <input
                id="drop-note"
                type="text"
                value={note}
                onChange={(e) => onNoteChange(e.target.value)}
                placeholder="Where the cases went or any note for the brand…"
                maxLength={500}
                className="w-full rounded-xl px-3 py-2.5 text-base"
                style={{
                  background: "#fafaf7",
                  border: "1px solid #d5d8cb",
                  color: "#14160f",
                }}
              />
            </div>
          </div>

          {error ? (
            <p className="text-xs font-semibold m-0" style={{ color: "#c8501a" }}>
              {error}
            </p>
          ) : null}

          <button
            type="button"
            disabled={busy || preparingPhoto}
            onClick={onConfirm}
            className="w-full min-h-[48px] py-3.5 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55 transition"
            style={{
              background: ctaBg,
              color: ctaInk,
            }}
          >
            <PackageCheck size={17} aria-hidden="true" />
            <span>
              {busy
                ? "Saving confirmation…"
                : preparingPhoto
                  ? "Preparing photo…"
                  : info.alreadyConfirmed
                    ? photoPreviewUrl
                      ? "Save delivery photo"
                      : "Update confirmation details"
                    : photoPreviewUrl
                      ? "Confirm Box Received + Photo"
                      : "Confirm Box Received"}
            </span>
          </button>

          <p
            className="text-[11px] text-center m-0"
            style={{ color: "#7a7f70" }}
          >
            No account or login needed · Powered by Spark
          </p>
        </div>
      </div>
    </main>
  );
};

const PublicCaseDrop: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const origin = useMemo(apiOrigin, []);
  const [info, setInfo] = useState<CaseDropPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [recipientName, setRecipientName] = useState("");
  const [note, setNote] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const photoSeqRef = useRef(0);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!token) {
      setLoadError("Missing delivery link.");
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setLoadError(null);
    fetch(`${origin}/api/public/case-drop/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as CaseDropPayload & {
          message?: string;
        };
        if (!active) return;
        if (!res.ok) {
          setLoadError(data.message || "This delivery link is invalid or expired.");
          return;
        }
        setInfo(data);
        if (data.deliveryProof?.recipientName) {
          setRecipientName(data.deliveryProof.recipientName);
        }
        if (data.deliveryProof?.note) {
          setNote(data.deliveryProof.note);
        }
      })
      .catch(() => {
        if (active) setLoadError("Could not load delivery details right now.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [origin, token]);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  const handlePickPhoto = useCallback(
    async (rawFile: File | null) => {
      const seq = ++photoSeqRef.current;
      setSubmitError(null);
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      if (!rawFile) {
        setPhotoFile(null);
        setPhotoPreviewUrl(null);
        setPreparingPhoto(false);
        return;
      }
      setPhotoFile(null);
      setPhotoPreviewUrl(null);
      setPreparingPhoto(true);
      try {
        const memFile = await snapshotFileToMemory(rawFile);
        const prepared = await prepareImageForUpload(
          memFile,
          RECEIPT_UPLOAD_PREP,
        );
        if (photoSeqRef.current !== seq) return;
        setPhotoFile(prepared);
        setPhotoPreviewUrl(URL.createObjectURL(prepared));
      } catch {
        const fallback = await snapshotFileToMemory(rawFile).catch(() => rawFile);
        if (photoSeqRef.current !== seq) return;
        setPhotoFile(fallback);
        setPhotoPreviewUrl(URL.createObjectURL(fallback));
      } finally {
        if (photoSeqRef.current === seq) {
          setPreparingPhoto(false);
        }
      }
    },
    [photoPreviewUrl],
  );

  const handleConfirm = useCallback(async () => {
    if (!token || submittingRef.current || preparingPhoto) return;
    submittingRef.current = true;
    setBusy(true);
    setSubmitError(null);
    try {
      const endpoint = `${origin}/api/public/case-drop/${encodeURIComponent(token)}/confirm`;
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 45_000);
      let res: Response;
      try {
        if (photoFile) {
          const form = new FormData();
          form.append("photo", photoFile);
          if (recipientName.trim()) form.append("recipientName", recipientName.trim());
          if (note.trim()) form.append("note", note.trim());
          res = await fetch(endpoint, {
            method: "POST",
            body: form,
            signal: controller.signal,
          });
        } else {
          res = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              recipientName: recipientName.trim(),
              note: note.trim(),
            }),
            signal: controller.signal,
          });
        }
      } finally {
        window.clearTimeout(timeoutId);
      }
      const data = (await res.json().catch(() => ({}))) as CaseDropPayload & {
        ok?: boolean;
        message?: string;
      };
      if (!res.ok || !data.ok) {
        setSubmitError(
          data.message || "Could not confirm delivery right now. Please try again.",
        );
        return;
      }
      setInfo(data);
      setPhotoFile(null);
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl);
        setPhotoPreviewUrl(null);
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setSubmitError("Confirmation timed out — check your signal and try again.");
      } else {
        setSubmitError("Network error while confirming delivery. Please try again.");
      }
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }, [token, preparingPhoto, origin, photoFile, recipientName, note, photoPreviewUrl]);

  if (loading) {
    return (
      <main
        data-theme="spark-v2"
        data-spark-mode="light"
        className="min-h-[100dvh] flex items-start justify-center px-4 py-8 sm:py-12"
        style={{ background: "#f6f6f2", color: "#14160f", colorScheme: "light" }}
        aria-busy="true"
        aria-label="Loading delivery card"
      >
        <div
          className="w-full max-w-md rounded-2xl overflow-hidden"
          style={{ background: "#ffffff", border: "1px solid #e2e4d8" }}
        >
          <div
            className="px-5 py-4 space-y-2"
            style={{ borderBottom: "1px solid #e2e4d8", background: "#f5f6f0" }}
          >
            <div className="skeleton-block rounded" style={{ height: 11, width: 150 }} />
            <div className="skeleton-block rounded-md" style={{ height: 24, width: "72%" }} />
            <div className="skeleton-block rounded" style={{ height: 12, width: "58%" }} />
          </div>
          <div className="p-5 space-y-4">
            <div className="flex gap-2">
              <div className="skeleton-block rounded-full" style={{ height: 24, width: 84 }} />
              <div className="skeleton-block rounded-full" style={{ height: 24, width: 112 }} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="skeleton-block rounded-xl" style={{ height: 40 }} />
              <div className="skeleton-block rounded-xl" style={{ height: 40 }} />
            </div>
            <div className="space-y-2.5">
              <div className="skeleton-block rounded-xl" style={{ height: 40 }} />
              <div className="skeleton-block rounded-xl" style={{ height: 40 }} />
            </div>
            <div className="skeleton-block rounded-xl" style={{ height: 48 }} />
          </div>
        </div>
      </main>
    );
  }

  if (loadError || !info) {
    return (
      <PublicDeadLink
        eyebrow="Case Drop Delivery"
        title="Delivery link unavailable."
        message={loadError || "This link could not be loaded."}
      />
    );
  }

  return (
    <CaseDropCardView
      info={info}
      recipientName={recipientName}
      note={note}
      photoPreviewUrl={photoPreviewUrl}
      preparingPhoto={preparingPhoto}
      busy={busy}
      error={submitError}
      onRecipientChange={setRecipientName}
      onNoteChange={setNote}
      onPickPhoto={(f) => void handlePickPhoto(f)}
      onRemovePhoto={() => void handlePickPhoto(null)}
      onConfirm={() => void handleConfirm()}
    />
  );
};

export default PublicCaseDrop;
