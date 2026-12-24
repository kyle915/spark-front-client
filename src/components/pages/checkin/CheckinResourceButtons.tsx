import { useEffect, useState } from "react";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import { toSafeHref } from "@/utils/safeUrl";
import type { CheckinResource } from "./checkinTypes";
import { resourceCard } from "./checkinStyles";

/**
 * Full-screen QR viewer.
 *
 * Sized and coloured for ONE job: a consumer scanning it off the BA's phone from
 * a foot or two away. That drives three things worth not "tidying" later —
 *
 *  - the code sits on PURE WHITE with its own padding. No scrim, no accent wash
 *    and no opacity over the image: tinting a QR is how you make it unreadable
 *    to a camera that's already fighting store glare.
 *  - it takes essentially the full viewport width. The source PNG is 1230px, so
 *    even at full width on a 3x phone it's being downscaled, never blown up.
 *  - the sheet scrolls, so the code never gets shrunk to fit next to the caption
 *    on a short screen.
 */
function QrViewer({
  resource,
  onClose,
}: {
  resource: CheckinResource;
  onClose: () => void;
}) {
  useEscapeClose(true, onClose, { priority: LAYER_PRIORITY.SHEET });

  // Don't let the page behind scroll under the viewer.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={resource.label}
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        background: "rgba(8,10,14,0.88)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "flex-start",
        padding: "18px 12px 28px",
        overflowY: "auto",
        WebkitOverflowScrolling: "touch",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          width: "100%",
          maxWidth: 560,
          gap: 12,
          marginBottom: 12,
          flex: "0 0 auto",
        }}
      >
        <span style={{ color: "#fff", fontSize: 15, fontWeight: 600 }}>
          {resource.label}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          style={{
            border: "1px solid rgba(255,255,255,0.35)",
            background: "rgba(255,255,255,0.08)",
            color: "#fff",
            borderRadius: 999,
            width: 44,
            height: 44,
            minWidth: 44,
            minHeight: 44,
            fontSize: 20,
            lineHeight: 1,
            cursor: "pointer",
            flex: "0 0 auto",
          }}
        >
          &times;
        </button>
      </div>

      {/* Stop clicks on the code itself from dismissing it — a consumer leaning
          in to scan will touch the screen, and losing the code mid-scan is the
          one failure this flow can't afford. */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "#fff",
          borderRadius: "var(--spark-radius-control)",
          padding: 14,
          width: "100%",
          maxWidth: 520,
          flex: "0 0 auto",
          boxShadow: "0 18px 50px rgba(0,0,0,0.45)",
        }}
      >
        <img
          src={resource.url}
          alt={resource.label}
          style={{ display: "block", width: "100%", height: "auto" }}
        />
      </div>

      <p
        style={{
          color: "rgba(255,255,255,0.86)",
          fontSize: 13.5,
          lineHeight: 1.45,
          textAlign: "center",
          maxWidth: 420,
          margin: "14px 0 0",
          flex: "0 0 auto",
        }}
      >
        {resource.note || "Have them scan this with their phone camera."}
        <br />
        <span style={{ opacity: 0.65 }}>
          Turn your screen brightness up if it won&apos;t scan.
        </span>
      </p>
    </div>
  );
}

/**
 * The brand's BA references as buttons, inside the Shift prep & resources drawer.
 *
 * Renders nothing when the brand has none configured, which is most of them — an
 * empty bordered box would be worse than the absence.
 */
export default function CheckinResourceButtons({
  resources,
  accent,
}: {
  resources: CheckinResource[];
  accent: string;
}) {
  const [viewing, setViewing] = useState<CheckinResource | null>(null);
  if (!resources.length) return null;

  return (
    <>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          margin: "0 0 14px",
        }}
      >
        {resources.map((r, i) => {
          const body = (
            <>
              <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{r.label}</span>
                {r.note ? (
                  <span style={{ color: "#434a4e", fontSize: 12.5, opacity: 1 }}>{r.note}</span>
                ) : null}
              </span>
              <span style={{ fontSize: 18, opacity: 0.6 }} aria-hidden="true">
                {r.kind === "image" ? "⤢" : "↗"}
              </span>
            </>
          );

          // An image opens the viewer in place; anything else stays a real
          // anchor, so long-press, "open in new tab" and copy-link all keep
          // working for a BA who wants the deck on another device.
          return r.kind === "image" ? (
            <button
              key={`${r.url}-${i}`}
              type="button"
              onClick={() => setViewing(r)}
              style={resourceCard(accent)}
            >
              {body}
            </button>
          ) : toSafeHref(r.url) ? (
            <a
              key={`${r.url}-${i}`}
              href={toSafeHref(r.url) ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              style={resourceCard(accent)}
            >
              {body}
            </a>
          ) : null;
        })}
      </div>
      {viewing ? (
        <QrViewer resource={viewing} onClose={() => setViewing(null)} />
      ) : null}
    </>
  );
}
