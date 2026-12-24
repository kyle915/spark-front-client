import {
  scrollToCompletenessTarget,
  type CompletenessItem,
} from "./checkinCompleteness";
import { computeCompletionSummary } from "./oneHandedCheckin";
import { tf, useFieldLocale } from "./fieldLocale";
import { StrokeCheckBadge } from "@/motion/ProgressMoments";

export function RecapCompletionBar({
  totalCheckpoints,
  items,
  sticky = true,
}: {
  totalCheckpoints: number;
  items: CompletenessItem[];
  /** When false, renders inline without creating a nested sticky header. */
  sticky?: boolean;
}) {
  const [lang] = useFieldLocale();
  const summary = computeCompletionSummary({
    totalCheckpoints,
    remainingItems: items.length,
  });
  const done = items.length === 0;
  const nextItem = items[0] ?? null;

  return (
    <div
      role="region"
      aria-label={tf(lang, "Recap completion progress")}
      data-testid="recap-completion-bar"
      style={{
        ...(sticky
          ? {
              position: "sticky" as const,
              top: 0,
              zIndex: 20,
            }
          : {}),
        padding: "8px 12px 10px",
        borderRadius: "var(--spark-radius-control)",
        background: done
          ? "var(--spark-ok-bg, #f0fdf4)"
          : "#ffffff",
        border: done
          ? "1px solid var(--spark-ok-border, #86efac)"
          : "1px solid rgba(23, 26, 28, 0.12)",
        boxShadow: "0 2px 8px rgba(23, 26, 28, 0.05)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          minHeight: 28,
          marginBottom: 6,
        }}
      >
        <span
          data-testid="recap-completion-summary"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13,
            fontWeight: 700,
            fontVariantNumeric: "tabular-nums",
            color: done ? "var(--spark-ok-ink, #17683e)" : "#171a1c",
          }}
        >
          {done ? <StrokeCheckBadge done accent="#17683e" size={16} /> : null}
          <span>
            {lang === "es"
              ? `${summary.completed} de ${summary.total} listos`
              : `${summary.completed} of ${summary.total} ready`}
          </span>
        </span>
        {nextItem ? (
          <button
            type="button"
            onClick={() => scrollToCompletenessTarget(nextItem.target)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              minHeight: 44,
              margin: "-8px -4px -8px 0",
              border: "none",
              background: "transparent",
              color: "#171a1c",
              fontSize: 12.5,
              fontWeight: 700,
              textDecoration: "underline",
              textUnderlineOffset: 2,
              cursor: "pointer",
              padding: "0 6px",
              whiteSpace: "nowrap",
            }}
          >
            {tf(lang, "Next needed")}
          </button>
        ) : null}
      </div>
      <div
        style={{
          height: 4,
          borderRadius: 999,
          background: "rgba(23, 26, 28, 0.1)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${summary.pct}%`,
            height: "100%",
            borderRadius: 999,
            background: done ? "var(--spark-ok-ink, #17683e)" : "#171a1c",
            transition: "width 180ms ease-out",
          }}
        />
      </div>
    </div>
  );
}

/**
 * Tappable pre-submit checklist on the walk-up recap.
 *
 * Mirrors what Submit already checks (plus advisory photo-bucket and
 * receipt nudges). Tapping a row scrolls to that field and focuses it.
 * It never disables Submit — failed/offline photos still file by the
 * existing rules.
 */
export function RecapCompletenessChecklist({
  items,
  canLeavePhotos = true,
}: {
  items: CompletenessItem[];
  /** False until a photo has gone up: until then Submit asks for one. */
  canLeavePhotos?: boolean;
}) {
  const [lang] = useFieldLocale();
  if (items.length === 0) {
    return (
      <p
        aria-live="polite"
        style={{
          margin: 0,
          padding: "12px 14px",
          borderRadius: "var(--spark-radius-control)",
          border: "1px solid rgba(46,125,50,0.35)",
          background: "rgba(46,125,50,0.08)",
          color: "#171a1c",
          fontSize: 14,
          fontWeight: 600,
          display: "flex",
          alignItems: "center",
          gap: 10,
        }}
      >
        <StrokeCheckBadge done accent="#166534" size={20} />
        <span>{tf(lang, "Everything's filled in — ready to submit.")}</span>
      </p>
    );
  }
  return (
    <div
      aria-label={tf(lang, "Before you submit")}
      style={{
        border: "1px solid rgba(0,0,0,0.14)",
        borderRadius: "var(--spark-radius-control)",
        background: "#fff",
        padding: "12px 14px",
      }}
    >
      <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "#171a1c" }}>
        {lang === "es"
          ? `Antes de enviar — ${items.length} ${items.length === 1 ? "punto" : "puntos"} por revisar`
          : `Before you submit — ${items.length} thing${items.length === 1 ? "" : "s"} to check`}
      </p>
      <p style={{ margin: "4px 0 0", fontSize: 13, color: "#434a4e" }}>
        {canLeavePhotos
          ? tf(lang, "Tap one to jump to it. You can still submit with photos missing.")
          : tf(lang, "Tap one to jump to it.")}
      </p>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          marginTop: 10,
          maxHeight: 220,
          overflowY: "auto",
        }}
      >
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => scrollToCompletenessTarget(item.target)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              minHeight: 48,
              padding: "10px 12px",
              borderRadius: "var(--spark-radius-control)",
              border: "1px solid rgba(0,0,0,0.16)",
              background: "#f2f4f4",
              color: "#171a1c",
              fontSize: 14,
              fontWeight: 600,
              textAlign: "left",
              cursor: "pointer",
            }}
          >
            <StrokeCheckBadge done={false} size={18} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Photo-quality nudges with Retake (remove + shoot again) / Keep. */
export function PhotoQualityWarnings({
  warnings,
  onKeep,
  onRetake,
}: {
  warnings: { photoId: string; message: string; name: string }[];
  onKeep: (photoId: string) => void;
  onRetake: (photoId: string) => void;
}) {
  const [lang] = useFieldLocale();
  if (!warnings.length) return null;
  return (
    <div
      style={{
        border: "1px solid #ab3a0c",
        borderRadius: "var(--spark-radius-control)",
        background: "#fff",
        padding: "12px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <p style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
        {tf(lang, "Check these photos while you're still here")}
      </p>
      {warnings.map((w) => (
        <div key={w.photoId} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <p style={{ margin: 0, fontSize: 14 }}>
            <strong>{w.name || tf(lang, "Photo")}</strong> — {w.message}
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => onRetake(w.photoId)}
              style={{
                flex: 1,
                minHeight: 48,
                borderRadius: "var(--spark-radius-control)",
                border: "1px solid rgba(0,0,0,0.2)",
                background: "transparent",
                fontSize: 14,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {tf(lang, "Retake")}
            </button>
            <button
              type="button"
              onClick={() => onKeep(w.photoId)}
              style={{
                flex: 1,
                minHeight: 48,
                borderRadius: "var(--spark-radius-control)",
                border: "none",
                background: "#f2f3ee",
                color: "#111415",
                fontSize: 14,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {tf(lang, "Keep")}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
