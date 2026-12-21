import { useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { RecapPhotoImg } from "@/recap/RecapPhotoImg";
import { useRecapPhotoSrc } from "@/recap/recapPhotoLoader";
import { CopyBrandedCardButton } from "./CopyBrandedCardButton";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";

const IMAGE_FILE_EXT_RE =
  /\.(?:heic|heif|jpe?g|png|webp|gif|bmp|tiff?|avif|mp4|mov|m4v|webm)$/i;
const CAMERA_PREFIX_RE =
  /^(?:img|dsc|pxl|dcim|mvimg|vid|mov|photo|image|screenshot|screen\s*shot|file|snap|capture|upload|blob|fullsizerender)[\s_\-.]*\d*/i;

/**
 * Detects raw camera / device filenames like `IMG_4829.HEIC`, `PXL_20261210.jpg`,
 * or UUID uploads so editorial lightboxes can prefer a clean human caption.
 */
function isRawCameraFilename(value: string | null | undefined): boolean {
  const s = (value ?? "").trim();
  if (!s || !IMAGE_FILE_EXT_RE.test(s)) return false;
  if (!/\s/.test(s)) return true;
  return CAMERA_PREFIX_RE.test(s);
}

export type PhotoLightboxItem = {
  name?: string;
  url: string;
  /** Original un-rewritten URL (e.g. `.heic`) for client-side fallback decode. */
  rawUrl?: string | null;
  /** Optional pre-sized thumbnail for the filmstrip; derived from `url` when absent. */
  thumb?: string;
  caption?: string;
};

// The lightbox always sits on its own dark scrim, in either appearance, so
// its colours are fixed light-on-dark. Theme tokens flip to dark ink in light
// mode, which made the arrows and close button black-on-black.
const C = {
  text: "#f2f3ee",
  lime: "#f2f3ee",
  border: "rgba(255,255,255,0.32)",
  surface: "#11140e",
  muted: "rgba(255,255,255,0.55)",
  faint: "rgba(255,255,255,0.4)",
} as const;

/**
 * Shared recap + campaign photo overlay.
 * Esc / ArrowLeft / ArrowRight, click-to-zoom, thumb strip. No slideshow or share chrome.
 */
export function PhotoLightbox({
  photos,
  index,
  onClose,
  onStep,
  loop = false,
  headerAction,
  hideCopyCard = false,
}: {
  photos: ReadonlyArray<PhotoLightboxItem>;
  index: number;
  onClose: () => void;
  onStep: (next: number) => void;
  loop?: boolean;
  headerAction?: ReactNode;
  hideCopyCard?: boolean;
}) {
  const photo = photos[index];
  const last = photos.length - 1;
  const hasPrev = loop ? photos.length > 1 : index > 0;
  const hasNext = loop ? photos.length > 1 : index < last;
  const [zoom, setZoom] = useState(1);

  const stagePhoto = useRecapPhotoSrc({
    displayUrl: photo?.url ?? null,
    rawUrl: photo?.rawUrl ?? null,
    width: "full",
  });

  useEffect(() => {
    setZoom(1);
  }, [index]);

  useEscapeClose(Boolean(photo), onClose, { priority: LAYER_PRIORITY.TOP });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" && hasPrev) {
        e.preventDefault();
        onStep(loop ? (index - 1 + photos.length) % photos.length : index - 1);
      } else if (e.key === "ArrowRight" && hasNext) {
        e.preventDefault();
        onStep(loop ? (index + 1) % photos.length : index + 1);
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        setZoom((z) => Math.min(3, z + 0.5));
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        setZoom((z) => Math.max(1, z - 0.5));
      } else if (e.key === "0") {
        e.preventDefault();
        setZoom(1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hasNext, hasPrev, index, loop, onClose, onStep, photos.length]);

  if (!photo) return null;

  const captionText = (photo.caption ?? "").trim();
  const nameText = (photo.name ?? "").trim();
  const humanName = nameText && !isRawCameraFilename(nameText) ? nameText : "";
  const showSecondaryName = Boolean(
    captionText &&
      humanName &&
      captionText.toLowerCase() !== humanName.toLowerCase() &&
      !captionText.toLowerCase().includes(humanName.toLowerCase()),
  );
  const accessibleLabel =
    captionText || humanName || nameText || `Photo ${index + 1} of ${photos.length}`;
  const cardTitle = humanName || captionText || "Field activation";
  const cardCaption =
    captionText && captionText !== cardTitle ? captionText : null;

  const arrowBtn: React.CSSProperties = {
    background: "rgba(10,13,9,0.6)",
    color: C.text,
    border: `1px solid ${C.border}`,
    borderRadius: 9999,
    width: 44,
    height: 44,
    lineHeight: 1,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    flex: "0 0 auto",
  };

  const stepPrev = () =>
    onStep(loop ? (index - 1 + photos.length) % photos.length : index - 1);
  const stepNext = () =>
    onStep(loop ? (index + 1) % photos.length : index + 1);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center p-4"
      style={{ background: "rgba(10,13,9,0.78)", backdropFilter: "blur(10px)" }}
      role="dialog"
      aria-modal="true"
      aria-label={accessibleLabel}
    >
      {!hideCopyCard || headerAction ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed top-4 right-16 z-[71] flex items-center gap-2"
        >
          {!hideCopyCard ? (
            <CopyBrandedCardButton
              variant="lightbox"
              card={{
                kind: "field-photo",
                photoUrl: stagePhoto.src || photo.url,
                fallbackPhotoUrl: photo.thumb ?? photo.rawUrl ?? null,
                title: cardTitle,
                caption: cardCaption,
              }}
            />
          ) : null}
          {headerAction}
        </div>
      ) : null}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        title="Close"
        className="fixed top-4 right-4 z-[71]"
        style={{
          background: "rgba(10,13,9,0.6)",
          color: C.text,
          border: `1px solid ${C.border}`,
          borderRadius: 9999,
          width: 40,
          height: 40,
          lineHeight: 1,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
        }}
      >
        <X size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>

      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center gap-3 sm:gap-4 min-h-0 flex-1"
        style={{ maxWidth: "100%", maxHeight: "100%" }}
      >
        {hasPrev ? (
          <button type="button" onClick={stepPrev} aria-label="Previous photo" style={arrowBtn}>
            <ChevronLeft size={22} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : (
          <span aria-hidden style={{ width: 44, flex: "0 0 auto" }} />
        )}

        <figure
          style={{
            margin: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            maxWidth: "min(90vw, 1100px)",
            minWidth: 0,
          }}
        >
          <div
            style={{
              overflow: zoom > 1 ? "auto" : "hidden",
              maxWidth: "100%",
              maxHeight: "72vh",
              borderRadius: 16,
              border: `1px solid ${C.border}`,
              background: C.surface,
              minWidth: stagePhoto.failed || stagePhoto.resolving ? 260 : undefined,
              minHeight: stagePhoto.failed || stagePhoto.resolving ? 200 : undefined,
            }}
          >
            {stagePhoto.failed ? (
              <div
                className="flex flex-col items-center justify-center gap-2 p-8 text-center"
                style={{ color: C.muted, minHeight: 200 }}
              >
                <span style={{ fontSize: 13 }}>Photo couldn&apos;t load</span>
                <button
                  type="button"
                  onClick={() => stagePhoto.retry()}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{
                    background: "rgba(255,255,255,0.1)",
                    color: C.text,
                    border: `1px solid ${C.border}`,
                  }}
                >
                  Retry
                </button>
              </div>
            ) : stagePhoto.src ? (
              <img
                ref={stagePhoto.attachRef}
                key={stagePhoto.src}
                src={stagePhoto.src}
                alt={captionText || humanName || nameText || `Photo ${index + 1}`}
                loading="eager"
                decoding="async"
                onLoad={stagePhoto.handleLoad}
                onError={stagePhoto.handleError}
                onClick={() => setZoom((z) => (z === 1 ? 2 : 1))}
                style={{
                  maxWidth: zoom === 1 ? "100%" : "none",
                  maxHeight: zoom === 1 ? "72vh" : "none",
                  width: zoom > 1 ? `${zoom * 100}%` : "auto",
                  objectFit: "contain",
                  display: "block",
                  cursor: zoom === 1 ? "zoom-in" : "zoom-out",
                  transformOrigin: "center top",
                }}
              />
            ) : (
              <div
                className="flex items-center justify-center p-10 mono text-xs"
                style={{ color: C.muted, minHeight: 200, letterSpacing: "0.12em" }}
              >
                LOADING PHOTO…
              </div>
            )}
          </div>
          {(captionText || nameText) && (
            <figcaption
              style={{
                marginTop: 12,
                fontSize: 13,
                color: C.muted,
                textAlign: "center",
                maxWidth: 720,
              }}
            >
              {captionText && showSecondaryName ? (
                <>
                  <span style={{ color: C.text }}>{captionText}</span>
                  <span style={{ display: "block", marginTop: 4, fontSize: 12 }}>
                    {humanName}
                  </span>
                </>
              ) : captionText ? (
                <span style={{ color: C.text }}>{captionText}</span>
              ) : (
                nameText
              )}
            </figcaption>
          )}
          <p
            className="mono"
            style={{
              marginTop: 8,
              fontSize: 12,
              letterSpacing: "0.14em",
              color: C.faint,
            }}
          >
            {index + 1} / {photos.length}
            {zoom > 1 ? ` · ${zoom}×` : " · CLICK TO ZOOM"}
          </p>
        </figure>

        {hasNext ? (
          <button type="button" onClick={stepNext} aria-label="Next photo" style={arrowBtn}>
            <ChevronRight size={22} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : (
          <span aria-hidden style={{ width: 44, flex: "0 0 auto" }} />
        )}
      </div>

      {photos.length > 1 && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex gap-2 overflow-x-auto mt-3 max-w-[min(90vw,1100px)] pb-1"
        >
          {photos.map((p, i) => {
            const on = i === index;
            return (
              <button
                key={`${p.url}-${i}`}
                type="button"
                onClick={() => onStep(i)}
                aria-label={`Photo ${i + 1}`}
                style={{
                  width: 48,
                  height: 48,
                  padding: 0,
                  borderRadius: 10,
                  overflow: "hidden",
                  border: on ? `2px solid ${C.lime}` : `1px solid ${C.border}`,
                  opacity: on ? 1 : 0.7,
                  flex: "0 0 auto",
                  background: C.surface,
                  cursor: "pointer",
                }}
              >
                <RecapPhotoImg
                  displayUrl={p.url}
                  rawUrl={p.rawUrl}
                  width={400}
                  eager={i < 16}
                  darkSurface
                  alt=""
                  className="w-full h-full"
                  unavailableLabel="—"
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default PhotoLightbox;
