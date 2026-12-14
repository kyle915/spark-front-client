import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties, type RefObject } from "react";
import { PHOTO_CAP } from "./photoCap";
import {
  bucketCountHint,
  isExpenseReceiptBucket,
  RECEIPT_PHOTO_TIP,
} from "./photoBuckets";
import {
  helperText,
  inkAccentOnLight,
  inkOnAccent,
  label,
  photoRemove,
  safeButtonAccent,
} from "./checkinStyles";
import type { Photo, PhotoBucket } from "./checkinTypes";
import { DEFAULT_QUICK_PHOTO_SLOTS, slotActionLabel } from "./oneHandedCheckin";

// Photo step components extracted from SparkCheckin.tsx in the step split.

/**
 * One labelled dropzone. Its own hidden input and its own slice of `photos`,
 * so a bucket never shows — or removes — another bucket's shots.
 *
 * The count is live and advisory. A BA who's short on consumer shots can see it
 * at a glance ("3 of 8 suggested"), but nothing here blocks Submit: failed
 * uploads already don't, and a soft target must not be stricter than a failed
 * upload. What the chip says, and why it must not look like a validation
 * error, is `bucketCountHint`.
 */
export function CorpoCardYesNo({
  value,
  accent,
  onChange,
}: {
  value: boolean | null;
  accent: string;
  onChange: (next: boolean) => void;
}) {
  const btnBg = safeButtonAccent(accent);
  const btnInk = inkOnAccent(btnBg);
  const choice = (yes: boolean) => {
    const selected = value === yes;
    return {
      flex: 1,
      minHeight: 44,
      borderRadius: 10,
      border: selected ? `2px solid ${btnBg}` : "1px solid #d6d3c8",
      background: selected ? btnBg : "#fff",
      color: selected ? btnInk : "#1c1917",
      fontWeight: 600,
      fontSize: 15,
    } as const;
  };
  return (
    <div data-completeness-target="corpo-card" style={{ scrollMarginTop: 108 }}>
      <label style={label}>
        Corporate Card Used <span style={{ color: "#EF5A2A" }}>*</span>
      </label>
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <button type="button" style={choice(true)} onClick={() => onChange(true)}>
          Yes
        </button>
        <button type="button" style={choice(false)} onClick={() => onChange(false)}>
          No
        </button>
      </div>
    </div>
  );
}

export function PhotoBucketZone({
  bucket,
  photos,
  onAdd,
  onRemove,
  onRetry,
  onKeep,
  onMovePhoto,
  allBuckets,
  initialMovingPhotoId = null,
  accent,
  collapsible = false,
  blockedPhotoIds,
  registerCameraTrigger,
}: {
  bucket: PhotoBucket;
  photos: Photo[];
  onAdd: (files: FileList | null, category: string | null) => void;
  onRemove: (id: string) => void;
  onRetry?: (id: string) => void;
  onKeep?: (id: string) => void;
  /** Reassign an uploaded photo to another bucket without re-uploading. */
  onMovePhoto?: (id: string, targetBucketId: string) => void;
  /** All photo buckets in this recap template (enables 1-tap Move when >= 2). */
  allBuckets?: ReadonlyArray<PhotoBucket>;
  /** Optional initial photo id with move sheet open (primarily for testing). */
  initialMovingPhotoId?: string | null;
  accent: string;
  /** When true (multi-bucket recaps), satisfied buckets collapse behind a compact toggle. */
  collapsible?: boolean;
  /** Photo IDs flagged as blocking (e.g. multiple receipts in one photo). Keeps bucket expanded. */
  blockedPhotoIds?: ReadonlySet<string>;
  /** Optional registry hook so summary-level Retake buttons reopen this bucket's camera input. */
  registerCameraTrigger?: (bucketId: string, trigger: (() => void) | null) => void;
}) {
  const libraryRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const [movingPhotoId, setMovingPhotoId] = useState<string | null>(initialMovingPhotoId);
  const canMoveBetweenBuckets = Boolean(
    onMovePhoto && allBuckets && allBuckets.length >= 2,
  );
  const activeMovingPhotoId =
    canMoveBetweenBuckets && movingPhotoId && photos.some((p) => p.id === movingPhotoId)
      ? movingPhotoId
      : null;

  useEffect(() => {
    if (!registerCameraTrigger) return;
    registerCameraTrigger(bucket.id, () => {
      setExpanded(true);
      if (cameraRef.current) {
        cameraRef.current.value = "";
        cameraRef.current.click();
      }
    });
    return () => registerCameraTrigger(bucket.id, null);
  }, [bucket.id, registerCameraTrigger]);

  // Count what actually landed, not what was picked — a photo still uploading
  // or failed isn't in the client's report yet, so counting it would tell a BA
  // they're done when they aren't.
  const done = photos.filter((p) => p.state === "done").length;
  const hint = bucketCountHint(done, bucket.min);
  const slotMet = bucket.min > 0 ? done >= bucket.min : done >= 1;
  const hasBlocked = photos.some((p) => Boolean(blockedPhotoIds?.has(p.id)));
  const hasAttention =
    hasBlocked ||
    photos.some(
      (p) =>
        p.state !== "done" ||
        Boolean(p.check && !p.check.dismissed && p.check.kind === "warn"),
    );
  const canCollapse = collapsible && slotMet && photos.length > 0 && !hasAttention;
  const isCollapsed = canCollapse && (expanded === null ? true : !expanded);

  const actionLabel = slotActionLabel(bucket.name);
  const strokeOnLight = inkAccentOnLight(accent);
  const atCap = photos.length >= PHOTO_CAP;
  const allowVideo = Boolean(bucket.accept?.includes("video"));
  const mediaWord = allowVideo ? "photos/videos" : "photos";

  const triggerLibrary = () => {
    setExpanded(true);
    if (libraryRef.current) {
      libraryRef.current.value = "";
      libraryRef.current.click();
    }
  };

  const triggerCamera = () => {
    setExpanded(true);
    if (cameraRef.current) {
      cameraRef.current.value = "";
      cameraRef.current.click();
    }
  };

  return (
    <div
      data-completeness-target={`bucket:${bucket.id}`}
      data-testid={`photo-bucket-${bucket.id}`}
      style={{
        scrollMarginTop: 108,
        padding: "12px 14px",
        borderRadius: 14,
        background: hasBlocked ? "#fef2f2" : slotMet ? "#f0fdf4" : "#faf7f1",
        border: hasBlocked
          ? "1.5px solid #dc2626"
          : slotMet
            ? "1.5px solid #86efac"
            : "1px solid rgba(28, 25, 23, 0.1)",
        transition: "background 160ms ease, border-color 160ms ease",
      }}
    >
      {isCollapsed ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
            <label
              style={{
                ...label,
                marginBottom: 0,
                flex: 1,
                color: "#14532d",
              }}
            >
              ✓ {bucket.name}
            </label>
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                fontVariantNumeric: "tabular-nums",
                color: "#166534",
                whiteSpace: "nowrap",
              }}
            >
              {hint ? hint.text : `${done} added`}
            </span>
          </div>
          {bucket.helper ? (
            <p style={{ ...helperText, fontSize: 12, margin: "-4px 0 0" }}>{bucket.helper}</p>
          ) : null}
          <div>
            <button
              type="button"
              aria-expanded={false}
              onClick={() => setExpanded(true)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                minHeight: 44,
                padding: "10px 14px",
                borderRadius: 10,
                border: "1px solid rgba(22, 101, 52, 0.3)",
                background: "#ffffff",
                color: "#14532d",
                fontSize: 13.5,
                fontWeight: 700,
                cursor: "pointer",
                touchAction: "manipulation",
              }}
            >
              View or edit photos ({photos.length})
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Responsive bucket header: side-by-side on tablet/desktop, stacked full-width title + 2-col button row on <=480px phones */}
          <div
            className="spark-checkin-photo-bucket-head"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div className="spark-checkin-photo-bucket-meta" style={{ flex: "1 1 0", minWidth: 0 }}>
              <label
                style={{
                  ...label,
                  marginBottom: 0,
                  color: hasBlocked ? "#991b1b" : slotMet ? "#14532d" : "#1c1917",
                  lineHeight: 1.3,
                }}
              >
                {slotMet && !hasBlocked ? `✓ ${bucket.name}` : bucket.name}
              </label>
              {hint ? (
                <p
                  style={{
                    margin: "3px 0 0",
                    fontSize: 12.5,
                    fontWeight: 700,
                    fontVariantNumeric: "tabular-nums",
                    color: hint.met ? "#166534" : "#57534e",
                  }}
                >
                  {hint.text}
                </p>
              ) : slotMet ? (
                <p
                  style={{
                    margin: "3px 0 0",
                    fontSize: 12.5,
                    fontWeight: 700,
                    fontVariantNumeric: "tabular-nums",
                    color: "#166534",
                  }}
                >
                  {done} added
                </p>
              ) : null}
              {bucket.helper ? (
                <p style={{ ...helperText, fontSize: 12, margin: "4px 0 0" }}>{bucket.helper}</p>
              ) : null}
              {isExpenseReceiptBucket(bucket.name) ? (
                <p style={{ ...helperText, fontSize: 12, margin: "4px 0 0" }}>{RECEIPT_PHOTO_TIP}</p>
              ) : null}
              {canCollapse ? (
                <button
                  type="button"
                  aria-expanded={true}
                  onClick={() => setExpanded(false)}
                  style={{
                    marginTop: 6,
                    display: "inline-flex",
                    alignItems: "center",
                    minHeight: 44,
                    padding: "0 2px",
                    border: "none",
                    background: "transparent",
                    color: "#14532d",
                    fontSize: 12.5,
                    fontWeight: 700,
                    textDecoration: "underline",
                    cursor: "pointer",
                  }}
                >
                  Hide photos ({photos.length})
                </button>
              ) : null}
            </div>

            {!atCap ? (
              <div
                className="spark-checkin-photo-bucket-actions"
                style={{
                  flex: "0 0 auto",
                  width: "clamp(146px, 44%, 196px)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <button
                  type="button"
                  onClick={triggerLibrary}
                  aria-label={actionLabel}
                  style={{
                    width: "100%",
                    minHeight: 46,
                    padding: "9px 12px",
                    borderRadius: 12,
                    background: "#ffffff",
                    border: `1.5px dashed ${strokeOnLight}`,
                    color: "#1c1917",
                    fontSize: 13.5,
                    fontWeight: 700,
                    lineHeight: 1.25,
                    textAlign: "center",
                    cursor: "pointer",
                    touchAction: "manipulation",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 1px 2px rgba(28, 25, 23, 0.04)",
                  }}
                >
                  {allowVideo ? "+ Upload media" : "+ Upload photo"}
                </button>
                <button
                  type="button"
                  onClick={triggerCamera}
                  aria-label={`Take photo for ${bucket.name}`}
                  style={{
                    width: "100%",
                    minHeight: 44,
                    padding: "8px 12px",
                    borderRadius: 10,
                    background: "rgba(28, 25, 23, 0.05)",
                    border: "1px solid rgba(28, 25, 23, 0.16)",
                    color: "#1c1917",
                    fontSize: 13,
                    fontWeight: 600,
                    lineHeight: 1.2,
                    textAlign: "center",
                    cursor: "pointer",
                    touchAction: "manipulation",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  Take photo
                </button>
              </div>
            ) : (
              <p
                style={{
                  color: "#44403c",
                  fontSize: 12,
                  fontWeight: 600,
                  margin: 0,
                  maxWidth: 150,
                  textAlign: "right",
                }}
              >
                Limit {PHOTO_CAP} {mediaWord}.
              </p>
            )}
          </div>

          {photos.length > 0 ? (
            renderPhotoThumbnails({
              photos,
              onRemove,
              onRetry,
              onKeep,
              blockedPhotoIds,
              canMove: canMoveBetweenBuckets,
              movingPhotoId: activeMovingPhotoId,
              currentBucketId: bucket.id,
              allBuckets,
              onToggleMove: (id) => {
                setExpanded(true);
                setMovingPhotoId((cur) => (cur === id ? null : id));
              },
              onSelectMoveTarget: (id, targetBucketId) => {
                setMovingPhotoId(null);
                onMovePhoto?.(id, targetBucketId);
              },
              onCancelMove: () => setMovingPhotoId(null),
              onRetake: (id) => {
                setExpanded(true);
                onRemove(id);
                cameraRef.current?.click();
              },
              onReplace: (id) => {
                setExpanded(true);
                onRemove(id);
                libraryRef.current?.click();
              },
            })
          ) : null}
        </>
      )}

      <PhotoFileInputs
        libraryRef={libraryRef}
        cameraRef={cameraRef}
        onFiles={(files) => onAdd(files, bucket.id)}
        accept={bucket.accept || "image/*"}
      />
    </div>
  );
}

/**
 * Library picker first, camera second.
 *
 * `capture="environment"` on the ONLY file input opens the camera on iOS and
 * blocks Camera Roll multi-select — the "Take photo" tile Kyle screenshotted
 * on Consumer Sampling Pictures. The library input has no capture attribute
 * and is `multiple`, so iOS offers Photo Library / Files and a BA can pick
 * the table, product, receipts, and crowd shots in one go. HEIC stays on
 * `accept="image/*"` (listing MIME types falls back to the Files app). Buckets
 * that opt into video pass `accept="image/*,video/*"` so library + camera
 * can add both.
 */
export function PhotoFileInputs({
  libraryRef,
  cameraRef,
  onFiles,
  accept = "image/*",
}: {
  libraryRef: RefObject<HTMLInputElement | null>;
  cameraRef: RefObject<HTMLInputElement | null>;
  onFiles: (files: FileList | null) => void;
  accept?: string;
}) {
  const handle = (e: ChangeEvent<HTMLInputElement>) => {
    onFiles(e.target.files);
    e.target.value = "";
  };
  const hiddenFileInputStyle: CSSProperties = {
    position: "fixed",
    left: -9999,
    top: -9999,
    width: 1,
    height: 1,
    opacity: 0,
    pointerEvents: "none",
  };
  return (
    <>
      <input
        ref={libraryRef}
        type="file"
        accept={accept}
        multiple
        style={hiddenFileInputStyle}
        onChange={handle}
      />
      <input
        ref={cameraRef}
        type="file"
        accept={accept}
        capture="environment"
        style={hiddenFileInputStyle}
        onChange={handle}
      />
    </>
  );
}

/** Uploaded slots get a solid green frame. Empty tiles stay a quiet hairline. */
function photoSlotFrame(
  state: Photo["state"],
  opts: { offlineQueued?: boolean } = {},
): CSSProperties {
  switch (state) {
    case "done":
      return {
        border: "2.5px solid #166534",
        boxShadow: "0 0 0 2px rgba(22, 101, 52, 0.2)",
      };
    case "failed":
      return opts.offlineQueued
        ? { border: "2.5px solid #b45309" }
        : { border: "2.5px solid #9b2c14" };
    case "uploading":
      return { border: "1px solid rgba(0,0,0,0.12)" };
    default: {
      const _exhaustive: never = state;
      return _exhaustive;
    }
  }
}

/** Compact corner status pill so the photo itself stays clearly visible. */
function photoStatusChip(
  state: Photo["state"],
  opts: { iconOnly?: boolean; offlineQueued?: boolean } = {},
): CSSProperties {
  const base: CSSProperties = {
    position: "absolute",
    left: 6,
    bottom: 6,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    minHeight: 22,
    minWidth: 22,
    padding: opts.iconOnly ? 0 : "0 7px",
    maxWidth: "calc(100% - 12px)",
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: "0.01em",
    lineHeight: 1,
    color: "#fff",
    boxShadow: "0 1px 3px rgba(0, 0, 0, 0.35)",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  };
  switch (state) {
    case "done":
      return { ...base, background: "rgba(22, 101, 52, 0.94)" };
    case "failed":
      return {
        ...base,
        background: opts.offlineQueued
          ? "rgba(180, 83, 9, 0.94)"
          : "rgba(155, 44, 20, 0.94)",
      };
    case "uploading":
      return { ...base, background: "rgba(20, 24, 26, 0.88)" };
    default: {
      const _exhaustive: never = state;
      return _exhaustive;
    }
  }
}

function renderPhotoThumbnails({
  photos,
  onRemove,
  onRetry,
  onKeep,
  onRetake,
  onReplace,
  blockedPhotoIds,
  canMove = false,
  movingPhotoId = null,
  currentBucketId,
  allBuckets,
  onToggleMove,
  onSelectMoveTarget,
  onCancelMove,
}: {
  photos: Photo[];
  onRemove: (id: string) => void;
  onRetry?: (id: string) => void;
  onKeep?: (id: string) => void;
  onRetake?: (id: string) => void;
  onReplace?: (id: string) => void;
  blockedPhotoIds?: ReadonlySet<string>;
  canMove?: boolean;
  movingPhotoId?: string | null;
  currentBucketId?: string;
  allBuckets?: ReadonlyArray<PhotoBucket>;
  onToggleMove?: (id: string) => void;
  onSelectMoveTarget?: (id: string, targetBucketId: string) => void;
  onCancelMove?: () => void;
}) {
  if (photos.length === 0) return null;
  const blockedFrame: CSSProperties = {
    border: "2.5px solid #dc2626",
    boxShadow: "0 0 0 2px rgba(220, 38, 38, 0.25)",
  };
  const movingPhoto =
    canMove && movingPhotoId
      ? photos.find((p) => p.id === movingPhotoId) ?? null
      : null;
  const flaggedPhotos = photos
    .map((photo, index) => ({
      photo,
      index,
      isBlocked: Boolean(blockedPhotoIds?.has(photo.id)),
      hasCheck: Boolean(photo.check && !photo.check.dismissed && photo.check.message),
    }))
    .filter((entry) => entry.isBlocked || entry.hasCheck);

  return (
    <div>
      <div
        data-testid="photo-thumbnail-grid"
        className="spark-checkin-photo-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: 10,
          marginTop: 12,
        }}
      >
        {photos.map((p) => {
          const isVideo = p.file.type.startsWith("video/");
          const isBlocked = Boolean(blockedPhotoIds?.has(p.id));
          const isOfflineQueued = p.state === "failed" && Boolean(p.failedOffline) && !p.unrecoverable;
          const frame = isBlocked
            ? blockedFrame
            : photoSlotFrame(p.state, { offlineQueued: isOfflineQueued });
          const isCompactCheck = !isBlocked && p.state === "done" && !isVideo;
          const tileReason =
            p.state === "failed"
              ? p.failReason?.trim() ||
                (isOfflineQueued
                  ? "Queued offline — uploads when back online"
                  : "Upload failed — tap Retry")
              : null;
          return (
            <div
              key={p.id}
              data-photo-blocked={isBlocked ? "multiple_receipts" : undefined}
              data-photo-state={isOfflineQueued ? "offline-queued" : p.state}
              style={{ minWidth: 0 }}
            >
              <div
                style={{
                  position: "relative",
                  width: "100%",
                  aspectRatio: "1 / 1",
                }}
              >
                {isVideo ? (
                  <video
                    src={p.previewUrl}
                    muted
                    playsInline
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      borderRadius: 10,
                      opacity: p.state === "done" ? 1 : isOfflineQueued ? 0.82 : 0.55,
                      ...frame,
                      background: "#111",
                      display: "block",
                    }}
                  />
                ) : p.previewUrl ? (
                  <img
                    src={p.previewUrl}
                    alt=""
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      borderRadius: 10,
                      opacity: p.state === "done" ? 1 : isOfflineQueued ? 0.82 : 0.55,
                      ...frame,
                      display: "block",
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      borderRadius: 10,
                      background: isBlocked
                        ? "#fee2e2"
                        : p.state === "done"
                          ? "#e7f6df"
                          : isOfflineQueued
                            ? "#fef3c7"
                            : "#e7e5e4",
                      ...frame,
                    }}
                  />
                )}
                <span
                  data-testid="photo-status-pill"
                  aria-label={
                    isBlocked
                      ? "2+ receipts"
                      : p.state === "done"
                        ? isVideo
                          ? "Video uploaded"
                          : "Uploaded"
                        : isOfflineQueued
                          ? "Queued offline"
                          : p.state === "failed"
                            ? "Upload failed"
                            : "Uploading"
                  }
                  title={isCompactCheck ? "Uploaded" : tileReason ?? undefined}
                  style={
                    isBlocked
                      ? { ...photoStatusChip(p.state), background: "#b91c1c" }
                      : photoStatusChip(p.state, {
                          iconOnly: isCompactCheck,
                          offlineQueued: isOfflineQueued,
                        })
                  }
                >
                  {isBlocked
                    ? "2+ receipts"
                    : p.state === "done"
                      ? isVideo
                        ? "✓ Video"
                        : "✓"
                      : isOfflineQueued
                        ? "Queued offline"
                        : p.state === "failed"
                          ? "Failed"
                          : "Uploading"}
                </span>
                {canMove ? (
                  <button
                    type="button"
                    data-testid="photo-move-bucket-btn"
                    aria-haspopup="menu"
                    aria-expanded={movingPhotoId === p.id}
                    aria-label="Move photo to another group"
                    onClick={() => onToggleMove?.(p.id)}
                    style={{
                      position: "absolute",
                      top: 4,
                      left: 4,
                      minHeight: 44,
                      minWidth: 44,
                      padding: "0 10px",
                      borderRadius: 999,
                      border:
                        movingPhotoId === p.id
                          ? "1px solid #86efac"
                          : "1px solid rgba(255, 255, 255, 0.32)",
                      background:
                        movingPhotoId === p.id
                          ? "#14532d"
                          : "rgba(20, 22, 15, 0.82)",
                      color: "#ffffff",
                      fontSize: 12,
                      fontWeight: 700,
                      lineHeight: 1,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                      touchAction: "manipulation",
                      zIndex: 2,
                      boxShadow: "0 1px 3px rgba(0, 0, 0, 0.3)",
                    }}
                  >
                    Move
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => onRemove(p.id)}
                  className="spark-checkin-photo-remove"
                  style={photoRemove}
                  aria-label="Remove photo"
                >
                  ×
                </button>
              </div>
              {p.state === "failed" ? (
                <div
                  data-testid="photo-tile-failure"
                  style={{
                    marginTop: 5,
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <p
                    data-testid="photo-tile-reason"
                    style={{
                      margin: 0,
                      fontSize: 11,
                      lineHeight: 1.3,
                      fontWeight: 600,
                      color: isOfflineQueued ? "#92400e" : "#991b1b",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {tileReason}
                  </p>
                  {onRetry && !p.unrecoverable ? (
                    <button
                      type="button"
                      data-testid="photo-tile-retry-btn"
                      aria-label={`Retry uploading ${p.file.name || "photo"}`}
                      onClick={() => onRetry(p.id)}
                      style={{
                        width: "100%",
                        minHeight: 44,
                        padding: "8px 10px",
                        borderRadius: 8,
                        border: isOfflineQueued
                          ? "1px solid rgba(180, 83, 9, 0.4)"
                          : "1px solid rgba(153, 27, 27, 0.4)",
                        background: isOfflineQueued ? "#fffbeb" : "#fef2f2",
                        color: isOfflineQueued ? "#92400e" : "#991b1b",
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: "pointer",
                        touchAction: "manipulation",
                      }}
                    >
                      Retry
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {movingPhoto && allBuckets && allBuckets.length >= 2 ? (
        <div
          data-testid="photo-move-bucket-menu"
          role="menu"
          aria-label="Move photo to another group"
          style={{
            marginTop: 10,
            padding: "12px",
            borderRadius: 12,
            background: "#ffffff",
            border: "1.5px solid rgba(28, 25, 23, 0.18)",
            boxShadow: "0 6px 18px rgba(20, 22, 15, 0.08)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              {movingPhoto.previewUrl && !movingPhoto.file.type.startsWith("video/") ? (
                <img
                  src={movingPhoto.previewUrl}
                  alt=""
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 8,
                    objectFit: "cover",
                    flexShrink: 0,
                    border: "1px solid rgba(28, 25, 23, 0.14)",
                  }}
                />
              ) : null}
              <div style={{ minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "#1c1917", lineHeight: 1.25 }}>
                  Move photo to another group
                </p>
                <p style={{ margin: "2px 0 0", fontSize: 11.5, color: "#57534e", lineHeight: 1.25 }}>
                  Switches right away — no re-upload needed.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onCancelMove?.()}
              style={{
                minHeight: 44,
                padding: "8px 14px",
                borderRadius: 999,
                border: "1px solid rgba(28, 25, 23, 0.16)",
                background: "#fafaf9",
                color: "#44403c",
                fontSize: 12.5,
                fontWeight: 600,
                cursor: "pointer",
                touchAction: "manipulation",
                flexShrink: 0,
              }}
            >
              Cancel
            </button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {allBuckets.map((target) => {
              const isCurrent = target.id === currentBucketId;
              return (
                <button
                  key={target.id}
                  type="button"
                  role="menuitem"
                  data-testid="photo-move-bucket-option"
                  data-target-bucket-id={target.id}
                  disabled={isCurrent}
                  aria-current={isCurrent ? "true" : undefined}
                  onClick={() => {
                    if (!isCurrent) onSelectMoveTarget?.(movingPhoto.id, target.id);
                  }}
                  style={{
                    width: "100%",
                    minHeight: 44,
                    padding: "9px 12px",
                    borderRadius: 10,
                    border: isCurrent
                      ? "1px solid rgba(22, 101, 52, 0.25)"
                      : "1px solid rgba(28, 25, 23, 0.14)",
                    background: isCurrent ? "#f0fdf4" : "#faf7f1",
                    color: isCurrent ? "#166534" : "#1c1917",
                    fontSize: 13.5,
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    textAlign: "left",
                    cursor: isCurrent ? "default" : "pointer",
                    touchAction: "manipulation",
                  }}
                >
                  <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>
                    {target.name}
                  </span>
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 700,
                      color: isCurrent ? "#166534" : "#57534e",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {isCurrent ? "Current" : "Move here →"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {flaggedPhotos.length > 0 ? (
        <div
          data-testid="photo-warning-stack"
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            marginTop: 10,
          }}
        >
          {flaggedPhotos.map(({ photo: p, index, isBlocked, hasCheck }) => {
            const isVideo = p.file.type.startsWith("video/");
            const showThumbPreview = Boolean(p.previewUrl && !isVideo);
            const photoRefLabel = photos.length > 1 ? `Photo #${index + 1}` : null;
            return (
              <div
                key={`warn-${p.id}`}
                style={{ display: "flex", flexDirection: "column", gap: 8 }}
              >
                {isBlocked ? (
                  <div
                    role="alert"
                    style={{
                      borderRadius: 12,
                      padding: "10px 12px",
                      background: "#fef2f2",
                      border: "1px solid #dc2626",
                      color: "#991b1b",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {showThumbPreview ? (
                        <img
                          src={p.previewUrl}
                          alt=""
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 8,
                            objectFit: "cover",
                            flexShrink: 0,
                            border: "1px solid rgba(220, 38, 38, 0.35)",
                          }}
                        />
                      ) : null}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <p style={{ fontSize: 13, fontWeight: 700, margin: 0, lineHeight: 1.3 }}>
                          {photoRefLabel ? `${photoRefLabel} · ` : ""}1 receipt per photo
                        </p>
                        <p style={{ fontSize: 12, margin: "2px 0 0", lineHeight: 1.35, color: "#7f1d1d" }}>
                          Remove this shot and upload a separate photo for each receipt.
                        </p>
                      </div>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                      {onRetake ? (
                        <button
                          type="button"
                          onClick={() => onRetake(p.id)}
                          aria-label="Remove this photo and take a photo of 1 receipt"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            minHeight: 44,
                            fontSize: 12.5,
                            fontWeight: 700,
                            padding: "8px 14px",
                            borderRadius: 999,
                            border: "1px solid #b91c1c",
                            background: "#dc2626",
                            color: "#ffffff",
                            cursor: "pointer",
                            boxShadow: "0 1px 3px rgba(220, 38, 38, 0.25)",
                          }}
                        >
                          Retake 1 receipt
                        </button>
                      ) : null}
                      {onReplace ? (
                        <button
                          type="button"
                          onClick={() => onReplace(p.id)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            minHeight: 44,
                            fontSize: 12.5,
                            fontWeight: 700,
                            padding: "8px 12px",
                            borderRadius: 999,
                            border: "1px solid #d6d3c8",
                            background: "#fff",
                            color: "#1c1917",
                            cursor: "pointer",
                          }}
                        >
                          Replace
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => onRemove(p.id)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          minHeight: 44,
                          fontSize: 12.5,
                          fontWeight: 700,
                          padding: "8px 10px",
                          border: "none",
                          background: "transparent",
                          color: "#991b1b",
                          textDecoration: "underline",
                          cursor: "pointer",
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : null}
                {hasCheck && p.check ? (
                  <div
                    style={{
                      borderRadius: 12,
                      padding: p.check.kind === "warn" ? "10px 12px" : "6px 10px",
                      background: p.check.kind === "warn" ? "#fffbeb" : "#ffffff",
                      border:
                        p.check.kind === "warn"
                          ? "1px solid #f59e0b"
                          : "1px solid rgba(28, 25, 23, 0.1)",
                      color:
                        p.check.kind === "warn"
                          ? "#78350f"
                          : p.check.kind === "ok"
                            ? "#166534"
                            : "#44403c",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {showThumbPreview && p.check.kind === "warn" ? (
                        <img
                          src={p.previewUrl}
                          alt=""
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 8,
                            objectFit: "cover",
                            flexShrink: 0,
                            border: "1px solid rgba(217, 119, 6, 0.35)",
                          }}
                        />
                      ) : null}
                      <p style={{ fontSize: 12.5, margin: 0, lineHeight: 1.4, flex: 1 }}>
                        {photoRefLabel ? <strong>{photoRefLabel}: </strong> : null}
                        {p.check.message}
                      </p>
                    </div>
                    {p.check.kind === "warn" || p.check.kind === "unavailable" ? (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                        {p.check.kind === "warn" && onRetake ? (
                          <button
                            type="button"
                            onClick={() => onRetake(p.id)}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              minHeight: 44,
                              fontSize: 12.5,
                              fontWeight: 700,
                              padding: "8px 14px",
                              borderRadius: 999,
                              border: "1px solid #d97706",
                              background: "#fff",
                              color: "#92400e",
                              cursor: "pointer",
                            }}
                          >
                            Retake
                          </button>
                        ) : null}
                        {p.check.kind === "warn" && onReplace ? (
                          <button
                            type="button"
                            onClick={() => onReplace(p.id)}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              minHeight: 44,
                              fontSize: 12.5,
                              fontWeight: 700,
                              padding: "8px 14px",
                              borderRadius: 999,
                              border: "1px solid #d6d3c8",
                              background: "#fff",
                              color: "#44403c",
                              cursor: "pointer",
                            }}
                          >
                            Replace
                          </button>
                        ) : null}
                        {onKeep ? (
                          <button
                            type="button"
                            onClick={() => onKeep(p.id)}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              minHeight: 44,
                              fontSize: 12.5,
                              fontWeight: 700,
                              padding: "8px 10px",
                              border: "none",
                              background: "transparent",
                              color: "#57534e",
                              textDecoration: "underline",
                              cursor: "pointer",
                            }}
                          >
                            Keep
                          </button>
                        ) : null}
                      </div>
                    ) : onKeep ? (
                      <button
                        type="button"
                        onClick={() => onKeep(p.id)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          minHeight: 44,
                          fontSize: 12,
                          fontWeight: 600,
                          marginTop: 2,
                          padding: "0 4px",
                          border: "none",
                          background: "transparent",
                          color: "#57534e",
                          textDecoration: "underline",
                          cursor: "pointer",
                        }}
                      >
                        Dismiss
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export function PhotoGrid({
  photos,
  onAdd,
  onTake,
  onRemove,
  onRetry,
  onKeep,
  onRetake,
  onReplace,
  accent,
  allowVideo = false,
  slotLabel,
  showQuickSlots = false,
  hideCounter = false,
  blockedPhotoIds,
}: {
  photos: Photo[];
  onAdd: () => void;
  onTake: () => void;
  onRemove: (id: string) => void;
  onRetry?: (id: string) => void;
  onKeep?: (id: string) => void;
  onRetake?: (id: string) => void;
  onReplace?: (id: string) => void;
  accent: string;
  allowVideo?: boolean;
  slotLabel?: string;
  showQuickSlots?: boolean;
  hideCounter?: boolean;
  blockedPhotoIds?: ReadonlySet<string>;
}) {
  const tile: CSSProperties = {
    flex: "1 1 132px",
    minWidth: 120,
    minHeight: 52,
    borderRadius: 12,
    fontWeight: 700,
    cursor: "pointer",
    padding: "12px 12px",
    touchAction: "manipulation",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  };
  const strokeOnLight = inkAccentOnLight(accent);
  const donePhotos = photos.filter((p) => p.state === "done");
  const done = donePhotos.length;
  const atCap = photos.length >= PHOTO_CAP;
  const mediaWord = allowVideo ? "photos/videos" : "photos";

  return (
    <div>
      {showQuickSlots ? (
        <div
          role="group"
          aria-label="Suggested demo photo slots"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: 8,
            margin: "6px 0 10px",
          }}
        >
          {DEFAULT_QUICK_PHOTO_SLOTS.map((slot, idx) => {
            const matched = donePhotos[idx];
            const filled = Boolean(matched);
            return (
              <button
                key={slot.key}
                type="button"
                onClick={onAdd}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  minHeight: 52,
                  padding: "8px 10px",
                  borderRadius: 12,
                  border: filled ? "1.5px solid #166534" : "1.5px dashed #a8a29e",
                  background: filled ? "#f0fdf4" : "#faf7f1",
                  color: filled ? "#14532d" : "#1c1917",
                  fontSize: 12,
                  fontWeight: 700,
                  textAlign: "left",
                  cursor: "pointer",
                  touchAction: "manipulation",
                }}
              >
                {matched?.previewUrl && !matched.file.type.startsWith("video/") ? (
                  <img
                    src={matched.previewUrl}
                    alt=""
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 8,
                      objectFit: "cover",
                      flexShrink: 0,
                    }}
                  />
                ) : null}
                <span style={{ lineHeight: 1.2 }}>
                  {filled ? `✓ ${slot.doneLabel}` : slot.addLabel}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
      {!hideCounter ? (
        <p
          style={{
            color: "#44403c",
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: "0.08em",
            fontVariantNumeric: "tabular-nums",
            opacity: 1,
            margin: "0 0 6px",
          }}
        >
          {done}/{PHOTO_CAP}
        </p>
      ) : null}
      {renderPhotoThumbnails({
        photos,
        onRemove,
        onRetry,
        onKeep,
        onRetake,
        onReplace,
        blockedPhotoIds,
      })}
      {!atCap ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: photos.length > 0 ? 10 : 4 }}>
          <button
            type="button"
            onClick={onAdd}
            style={{
              ...tile,
              background: "#ffffff",
              border: `1.5px dashed ${strokeOnLight}`,
              fontSize: 14,
              color: "#1c1917",
              boxShadow: "0 1px 2px rgba(0,0,0,0.06)",
            }}
          >
            {slotLabel ? `${slotLabel} (Library)` : allowVideo ? "Add media from library" : "Add from library"}
          </button>
          <button
            type="button"
            onClick={onTake}
            style={{
              ...tile,
              background: "rgba(28, 25, 23, 0.04)",
              border: "1px solid rgba(28, 25, 23, 0.2)",
              fontSize: 14,
              color: "#1c1917",
              opacity: 1,
            }}
          >
            {slotLabel ? `${slotLabel} (Camera)` : allowVideo ? "Take photo/video" : "Take photo"}
          </button>
        </div>
      ) : null}
      <p style={{ color: "#44403c", fontSize: 12, opacity: 1, margin: "6px 0 0" }}>
        {atCap
          ? `Limit ${PHOTO_CAP} ${mediaWord}. Remove one to add another.`
          : allowVideo
            ? "You can select many photos or videos from your library."
            : "You can select many from your library. iPhone photos are fine."}
      </p>
    </div>
  );
}

