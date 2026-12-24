import { useEffect, useRef, useState, type CSSProperties } from "react";
import { toSafeHref } from "@/utils/safeUrl";
import { card, helperText, hexRelativeLuminance } from "./checkinStyles";
import { useFieldLocale } from "./fieldLocale";
import {
  formatStorePlaybookBenchmark,
  normalizeStorePlaybook,
  shelfStatusLabel,
  storePrepKitHasContent,
  storePrepKitShouldStartOpen,
  storePrepKitShowsPinnedPlaybook,
  storePrepKitShowsPinnedRisk,
  type StorePlaybook,
  type StorePrepKit,
} from "./storePrepKit";

const title: CSSProperties = {
  fontSize: 16,
  fontWeight: 700,
  margin: 0,
  color: "#171a1c",
};

function riskStyles(level: "none" | "watch" | "high"): CSSProperties {
  switch (level) {
    case "high":
      return {
        border: "1px solid #b45309",
        background: "#fffbeb",
        color: "#78350f",
      };
    case "watch":
      return {
        border: "1px solid #a16207",
        background: "#fefce8",
        color: "#713f12",
      };
    case "none":
      return {
        border: "1px solid #166534",
        background: "#f0fdf4",
        color: "#14532d",
      };
    default: {
      const _exhaustive: never = level;
      return _exhaustive;
    }
  }
}

function RiskBanner({
  risk,
}: {
  risk: NonNullable<StorePrepKit["stockRisk"]>;
}) {
  return (
    <div
      role="status"
      style={{
        ...riskStyles(risk.level),
        borderRadius: "var(--spark-radius-control)",
        padding: "10px 12px",
        fontSize: 13,
        lineHeight: 1.4,
        fontWeight: 600,
      }}
    >
      {risk.reason}
    </div>
  );
}

function StorePlaybookCheatSheet({
  logisticsNotes,
  playbook,
  accent,
}: {
  logisticsNotes: string;
  playbook: StorePlaybook | null;
  accent: string;
}) {
  const cleanLogistics = logisticsNotes.trim();
  const benchmark = formatStorePlaybookBenchmark(playbook);
  const brightAccent = (hexRelativeLuminance(accent) ?? 1) > 0.84;

  return (
    <div
      data-testid="store-playbook-cheat-sheet"
      style={{
        marginTop: 10,
        borderRadius: "var(--spark-radius-control)",
        padding: "11px 12px",
        border: "1px solid rgba(23, 26, 28, 0.12)",
        background: "#f8f9f9",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <span
          style={{
            fontSize: 13,
            fontWeight: 700,
            color: "#171a1c",
          }}
        >
          Store cheat sheet
        </span>
        {playbook && playbook.priorVisits > 0 ? (
          <span
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: "#5b6469",
              background: "#f2f4f4",
              border: "1px solid rgba(23, 26, 28, 0.10)",
              borderRadius: "var(--spark-radius-control)",
              padding: "2px 8px",
            }}
          >
            From {playbook.priorVisits} prior visit
            {playbook.priorVisits === 1 ? "" : "s"}
          </span>
        ) : null}
      </div>

      {cleanLogistics ? (
        <p
          style={{
            margin: 0,
            fontSize: 13.5,
            lineHeight: 1.45,
            color: "#171a1c",
            fontWeight: 600,
            whiteSpace: "pre-wrap",
          }}
        >
          {cleanLogistics}
        </p>
      ) : null}

      {playbook?.topSkuSummary ? (
        <div
          style={{
            borderRadius: "var(--spark-radius-control)",
            padding: "7px 10px",
            background: brightAccent ? "#f2f4f4" : `${accent}18`,
            border: brightAccent
              ? "1px solid rgba(23, 26, 28, 0.14)"
              : `1px solid ${accent}55`,
            fontSize: 13,
            lineHeight: 1.4,
            fontWeight: 700,
            color: "#171a1c",
          }}
        >
          {playbook.topSkuSummary}
        </div>
      ) : null}

      {playbook && playbook.tips.length > 0 ? (
        <ul
          style={{
            margin: 0,
            paddingLeft: 18,
            listStyle: "disc",
            display: "flex",
            flexDirection: "column",
            gap: 5,
            color: "#2c3235",
            fontSize: 13,
            lineHeight: 1.42,
          }}
        >
          {playbook.tips.map((tip, idx) => (
            <li key={`${idx}-${tip.slice(0, 24)}`} style={{ fontWeight: 500 }}>
              {tip}
            </li>
          ))}
        </ul>
      ) : null}

      {benchmark ? (
        <p
          style={{
            margin: 0,
            fontSize: 12,
            color: "#5b6469",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {benchmark}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Pre-shift Store Playbook & Prep Kit on walk-up check-in: auto-surfaces a
 * compact Store Cheat Sheet (prior recap tips, fastest-moving SKU, store
 * logistics, and store benchmark) above the fold immediately on check-in,
 * alongside collapsible shelf checks, SKUs, talking points, and BA materials.
 */
export function StorePrepKitCard({
  kit,
  accent,
  origin,
  code,
  session,
}: {
  kit: StorePrepKit | null | undefined;
  accent: string;
  origin?: string;
  code?: string;
  session?: string | null;
}) {
  const [lang] = useFieldLocale();
  const riskWantsOpen = storePrepKitShouldStartOpen(kit);
  const [open, setOpen] = useState(riskWantsOpen);
  const [faqQuery, setFaqQuery] = useState("");
  const [setupZoomOpen, setSetupZoomOpen] = useState(false);
  const [audioSrc, setAudioSrc] = useState<string | null>(null);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioErr, setAudioErr] = useState("");
  const [audioUnavailable, setAudioUnavailable] = useState(false);
  // Kit often arrives after identify (store chosen) while this card stays
  // mounted — open once when watch/high risk first shows up.
  const autoOpenedForRisk = useRef(riskWantsOpen);
  useEffect(() => {
    if (!riskWantsOpen || autoOpenedForRisk.current) return;
    autoOpenedForRisk.current = true;
    setOpen(true);
  }, [riskWantsOpen]);
  useEffect(() => {
    // Clear cached brief URL when switching EN/ES so next play fetches that language
    setAudioSrc(null);
    setAudioErr("");
  }, [lang]);
  useEffect(() => {
    if (!setupZoomOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSetupZoomOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setupZoomOpen]);
  const precacheSetupUrl = (kit?.idealSetupImageUrl ?? "").trim();
  useEffect(() => {
    if (!precacheSetupUrl) return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    const payload = {
      type: "SPARK_CHECKIN_PRECACHE_MEDIA",
      urls: [precacheSetupUrl],
    };
    try {
      const ctrl = navigator.serviceWorker.controller;
      if (ctrl) {
        ctrl.postMessage(payload);
        return;
      }
      void navigator.serviceWorker.ready
        .then((reg) => {
          reg.active?.postMessage(payload);
        })
        .catch(() => {});
    } catch {
      /* ignore SW messaging failures in restricted webviews */
    }
  }, [precacheSetupUrl]);
  if (!storePrepKitHasContent(kit) || !kit) return null;

  const canPlayAudio =
    Boolean(origin && code && session) && kit.audioAvailable !== false;
  const handlePlayPrepAudio = async () => {
    if (!origin || !code || !session || audioLoading) return;
    setAudioLoading(true);
    setAudioErr("");
    try {
      const res = await fetch(
        `${origin}/api/public/checkin/${encodeURIComponent(code)}/prep-audio`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session, lang }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        available?: boolean;
        audioUrl?: string | null;
        audioBase64?: string | null;
        message?: string;
      };
      const src = data.audioUrl || data.audioBase64 || null;
      if (data.available === false) {
        // Pressing again won't help, and the written brief is on this card.
        setAudioUnavailable(true);
      } else if (!res.ok || !data.available || !src) {
        setAudioErr(data.message || "Audio brief is unavailable right now.");
      } else {
        setAudioSrc(src);
      }
    } catch {
      setAudioErr("You look offline — audio brief needs a connection.");
    } finally {
      setAudioLoading(false);
    }
  };

  const risk = kit.stockRisk;
  const playbook = normalizeStorePlaybook(kit.storePlaybook);
  const showPinnedRisk = storePrepKitShowsPinnedRisk(kit);
  const showPinnedPlaybook = storePrepKitShowsPinnedPlaybook(kit);
  const talkingPoints = (kit.talkingPoints ?? "").trim();
  const targetMsrp = (kit.targetMsrp ?? "").trim();
  const idealSetupUrl = (kit.idealSetupImageUrl ?? "").trim();
  const idealSetupNote = (kit.idealSetupNote ?? "").trim();
  const shopperFaqs = kit.shopperFaqs ?? [];
  const filteredFaqs = faqQuery.trim()
    ? shopperFaqs.filter((f) => {
        const q = faqQuery.trim().toLowerCase();
        return (
          f.question.toLowerCase().includes(q) ||
          f.answer.toLowerCase().includes(q)
        );
      })
    : shopperFaqs;
  const secondaryCount =
    (kit.lastShelfVisit ? 1 : 0) +
    (kit.skus?.length ? 1 : 0) +
    (kit.resources?.length ? 1 : 0) +
    (shopperFaqs.length ? 1 : 0) +
    (idealSetupUrl ? 1 : 0) +
    (talkingPoints || targetMsrp ? 1 : 0);

  return (
    <section style={{ ...card, marginBottom: 12 }} aria-label="Store prep kit">
      {canPlayAudio && audioUnavailable ? (
        <p style={{ ...helperText, margin: "0 0 10px" }}>
          {lang === "es"
            ? "El resumen en audio no está disponible en este momento. Los mismos detalles están escritos abajo."
            : "The audio brief isn't available right now. The same details are written below."}
        </p>
      ) : canPlayAudio ? (
        <div style={{ marginBottom: 10, display: "flex", flexDirection: "column", gap: 6 }}>
          <button
            type="button"
            disabled={audioLoading}
            onClick={() => void handlePlayPrepAudio()}
            style={{
              width: "100%",
              minHeight: 44,
              borderRadius: "var(--spark-radius-control)",
              border: "1px solid rgba(23, 26, 28, 0.16)",
              background: "#f8f9f9",
              color: "#171a1c",
              fontSize: 13,
              fontWeight: 700,
              padding: "6px 12px",
              cursor: audioLoading ? "wait" : "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            <span>
              {audioLoading
                ? lang === "es"
                  ? "Preparando audio…"
                  : "Preparing audio brief…"
                : lang === "es"
                  ? "Escuchar resumen de la tienda (45s)"
                  : "Listen to the store prep brief (45s)"}
            </span>
          </button>
          {audioSrc ? (
            <audio
              controls
              autoPlay
              src={audioSrc}
              style={{ width: "100%", height: 36 }}
            />
          ) : null}
          {audioErr ? (
            <p style={{ ...helperText, margin: 0, color: "#b91c1c" }}>{audioErr}</p>
          ) : null}
        </div>
      ) : null}
      {secondaryCount > 0 ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          style={{
            display: "flex",
            width: "100%",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            padding: 0,
            border: "none",
            background: "transparent",
            cursor: "pointer",
            font: "inherit",
            color: "inherit",
            textAlign: "left",
            minHeight: 44,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <p style={title}>
              {showPinnedPlaybook ? "Store playbook" : "Store prep kit"}
            </p>
            {!open ? (
              <p style={{ ...helperText, margin: "2px 0 0", color: "#5b6469" }}>
                {showPinnedPlaybook
                  ? shopperFaqs.length
                    ? `Shelf checks, SKUs, ${shopperFaqs.length} FAQs & materials inside`
                    : "Shelf checks, SKUs & BA materials inside"
                  : shopperFaqs.length
                    ? `Pitch, SKUs, ${shopperFaqs.length} shopper FAQs & materials`
                    : "Logistics, shelf notes, SKUs & BA materials"}
              </p>
            ) : null}
          </div>
          <span
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: "#171a1c",
              flexShrink: 0,
              textDecoration: open ? "none" : "underline",
              textUnderlineOffset: 2,
            }}
          >
            {open ? "Hide" : "Open prep"}
          </span>
        </button>
      ) : (
        <div style={{ minWidth: 0 }}>
          <p style={title}>
            {showPinnedPlaybook ? "Store playbook" : "Store prep kit"}
          </p>
        </div>
      )}

      {/* Stock risk stays visible above the fold even when secondary prep is collapsed. */}
      {showPinnedRisk && risk ? (
        <div style={{ marginTop: 10 }}>
          <RiskBanner risk={risk} />
        </div>
      ) : null}

      {/* Store Playbook Cheat Sheet auto-surfaces above the fold on check-in. */}
      {showPinnedPlaybook ? (
        <StorePlaybookCheatSheet
          logisticsNotes={kit.logisticsNotes ?? ""}
          playbook={playbook}
          accent={accent}
        />
      ) : null}

      {/* Ideal Tasting Table Setup Blueprint — tap to zoom full-screen in-store */}
      {idealSetupUrl ? (
        <div
          data-testid="checkin-ideal-setup-card"
          style={{
            marginTop: 10,
            borderRadius: "var(--spark-radius-control)",
            border: "1px solid rgba(23, 26, 28, 0.14)",
            background: "#f8f9f9",
            overflow: "hidden",
          }}
        >
          <button
            type="button"
            onClick={() => setSetupZoomOpen(true)}
            aria-label={
              lang === "es"
                ? "Ampliar foto de montaje ideal de la mesa"
                : "Zoom ideal tasting table setup reference photo"
            }
            style={{
              display: "flex",
              width: "100%",
              alignItems: "center",
              gap: 10,
              padding: "9px 10px",
              border: "none",
              background: "transparent",
              cursor: "pointer",
              textAlign: "left",
              color: "#171a1c",
              font: "inherit",
            }}
          >
            <img
              src={idealSetupUrl}
              alt="Ideal tasting table setup reference"
              loading="lazy"
              style={{
                width: 72,
                height: 54,
                objectFit: "cover",
                borderRadius: "var(--spark-radius-control)",
                border: "1px solid rgba(23, 26, 28, 0.12)",
                flexShrink: 0,
                background: "#e1e5e6",
              }}
            />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 6,
                }}
              >
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: "#171a1c",
                  }}
                >
                  {lang === "es" ? "Montaje ideal de mesa" : "Ideal table setup"}
                </span>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#434a4e",
                    textDecoration: "underline",
                    textUnderlineOffset: 2,
                    flexShrink: 0,
                  }}
                >
                  {lang === "es" ? "Ampliar" : "Tap to zoom"}
                </span>
              </div>
              <p
                style={{
                  margin: "3px 0 0",
                  fontSize: 12.5,
                  lineHeight: 1.38,
                  color: "#434a4e",
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {idealSetupNote ||
                  (lang === "es"
                    ? "Usa esta foto de referencia para alinear tu mesa y productos."
                    : "Match this visual blueprint for cloth, ice bucket, cups & forward-facing SKUs.")}
              </p>
            </div>
          </button>
        </div>
      ) : null}

      {setupZoomOpen && idealSetupUrl ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ideal Tasting Table Setup Reference"
          data-testid="checkin-ideal-setup-modal"
          onClick={() => setSetupZoomOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 90,
            background: "rgba(15, 16, 12, 0.86)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 640,
              borderRadius: "var(--spark-radius-control)",
              background: "#ffffff",
              color: "#171a1c",
              overflow: "hidden",
              boxShadow: "0 24px 64px rgba(0, 0, 0, 0.45)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                padding: "12px 14px",
                borderBottom: "1px solid rgba(23, 26, 28, 0.12)",
              }}
            >
              <strong style={{ fontSize: 14 }}>
                {lang === "es" ? "Montaje ideal de la mesa" : "Ideal tasting table setup"}
              </strong>
              <button
                type="button"
                onClick={() => setSetupZoomOpen(false)}
                style={{
                  padding: "6px 12px",
                  borderRadius: "var(--spark-radius-control)",
                  border: "1px solid rgba(23, 26, 28, 0.18)",
                  background: "#f2f4f4",
                  color: "#171a1c",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {lang === "es" ? "Cerrar" : "Close"}
              </button>
            </div>
            <img
              src={idealSetupUrl}
              alt="Ideal tasting table setup full reference"
              style={{
                display: "block",
                width: "100%",
                maxHeight: "68vh",
                objectFit: "contain",
                background: "#171a1c",
              }}
            />
            {idealSetupNote ? (
              <p
                style={{
                  margin: 0,
                  padding: "12px 14px",
                  fontSize: 13,
                  lineHeight: 1.45,
                  color: "#2c3235",
                }}
              >
                {idealSetupNote}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {open && secondaryCount > 0 ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 12,
            marginTop: 12,
            paddingTop: showPinnedPlaybook ? 10 : 0,
            borderTop: showPinnedPlaybook
              ? "1px solid rgba(23, 26, 28, 0.08)"
              : "none",
          }}
        >
          {kit.lastShelfVisit ? (
            <div>
              <p
                style={{
                  ...helperText,
                  fontWeight: 700,
                  margin: 0,
                  color: "#171a1c",
                }}
              >
                Last shelf check
              </p>
              <p style={{ ...helperText, margin: "4px 0 0" }}>
                {shelfStatusLabel(kit.lastShelfVisit.productOnShelf)}
                {kit.lastShelfVisit.eventDate
                  ? ` · ${kit.lastShelfVisit.eventDate}`
                  : ""}
                {kit.lastShelfVisit.priceTagVisible === "yes"
                  ? " · Price tag seen"
                  : kit.lastShelfVisit.priceTagVisible === "no"
                    ? " · No price tag"
                    : ""}
              </p>
            </div>
          ) : null}

          {talkingPoints || targetMsrp ? (
            <div>
              <p
                style={{
                  ...helperText,
                  fontWeight: 700,
                  margin: 0,
                  color: "#171a1c",
                }}
              >
                Pitch &amp; price
                {targetMsrp ? ` · Target MSRP $${targetMsrp.replace(/^\$/, "")}` : ""}
              </p>
              {talkingPoints ? (
                <p
                  style={{
                    ...helperText,
                    margin: "4px 0 0",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {talkingPoints}
                </p>
              ) : null}
            </div>
          ) : null}

          {kit.skus?.length ? (
            <div>
              <p
                style={{
                  ...helperText,
                  fontWeight: 700,
                  margin: 0,
                  color: "#171a1c",
                }}
              >
                SKUs for this shift
              </p>
              <p style={{ ...helperText, margin: "4px 0 0" }}>
                {kit.skus.join(" · ")}
              </p>
            </div>
          ) : null}

          {shopperFaqs.length > 0 ? (
            <div data-testid="store-prep-shopper-faqs" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <p
                  style={{
                    ...helperText,
                    fontWeight: 700,
                    margin: 0,
                    color: "#171a1c",
                  }}
                >
                  Shopper FAQs ({shopperFaqs.length})
                </p>
                <span style={{ fontSize: 12, color: "#5b6469", fontWeight: 600 }}>
                  Saved offline
                </span>
              </div>
              {shopperFaqs.length >= 4 ? (
                <input
                  type="search"
                  value={faqQuery}
                  onChange={(e) => setFaqQuery(e.target.value)}
                  placeholder="Filter FAQs (e.g. sugar, caffeine, price)…"
                  aria-label="Filter shopper FAQs"
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "9px 11px",
                    borderRadius: "var(--spark-radius-control)",
                    border: "1px solid rgba(23, 26, 28, 0.16)",
                    background: "#f8f9f9",
                    fontSize: 13.5,
                    color: "#171a1c",
                  }}
                />
              ) : null}
              {filteredFaqs.length === 0 ? (
                <p style={{ ...helperText, margin: 0, color: "#5b6469" }}>
                  No FAQs match &ldquo;{faqQuery.trim()}&rdquo;.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  {filteredFaqs.map((faq, idx) => (
                    <div
                      key={`${idx}-${faq.question.slice(0, 24)}`}
                      style={{
                        borderRadius: "var(--spark-radius-control)",
                        padding: "9px 11px",
                        border: "1px solid rgba(23, 26, 28, 0.10)",
                        background: "#f8f9f9",
                      }}
                    >
                      <p
                        style={{
                          margin: 0,
                          fontSize: 13,
                          fontWeight: 700,
                          color: "#171a1c",
                          lineHeight: 1.35,
                        }}
                      >
                        {faq.question}
                      </p>
                      <p
                        style={{
                          margin: "4px 0 0",
                          fontSize: 13,
                          color: "#434a4e",
                          lineHeight: 1.45,
                        }}
                      >
                        {faq.answer}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {kit.resources?.length ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <p
                style={{
                  ...helperText,
                  fontWeight: 700,
                  margin: 0,
                  color: "#171a1c",
                }}
              >
                BA materials
              </p>
              {kit.resources.map((r, i) => {
                const safeResourceHref = toSafeHref(r.url);
                if (!safeResourceHref) return null;
                return (
                <a
                  key={`${r.url}-${i}`}
                  href={safeResourceHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: "block",
                    padding: "10px 12px",
                    borderRadius: "var(--spark-radius-control)",
                    border:
                      (hexRelativeLuminance(accent) ?? 1) > 0.84
                        ? "1px solid rgba(23, 26, 28, 0.18)"
                        : `1px solid ${accent}55`,
                    background:
                      (hexRelativeLuminance(accent) ?? 1) > 0.84
                        ? "#f2f4f4"
                        : `${accent}14`,
                    color: "#171a1c",
                    fontWeight: 600,
                    fontSize: 14,
                    textDecoration: "none",
                    minHeight: 44,
                  }}
                >
                  {r.label}
                  {r.note ? (
                    <span
                      style={{
                        display: "block",
                        fontWeight: 500,
                        fontSize: 12,
                        color: "#434a4e",
                      }}
                    >
                      {r.note}
                    </span>
                  ) : null}
                </a>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
