import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Presentation,
} from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import PublicDeadLink from "@/public/PublicDeadLink";
import {
  SharedPhotoGallerySheet,
  type SharedPhotoGalleryItem,
} from "@/public/SharedPhotoGallerySheet";
import { RecapDocument } from "@/recap/RecapDocument";
import { RecapKpiStrip, type RecapKpiItem } from "@/recap/RecapDetailShell";
import { PhotoLightbox, type PhotoLightboxItem } from "@/shared/PhotoLightbox";
import { BeforeAfterPhotoSlider } from "@/components/reports/BeforeAfterPhotoSlider";
import PitchFootprintMap from "./PitchFootprintMap";
import { downloadBuyerDeckPptx } from "./buyerDeckPptx";
import { BuyerNextStepCard } from "./BuyerNextStepCard";
import {
  buildPitchStoreCsv,
  downloadCsvFile,
  sanitizeCsvFilename,
} from "./pitchCsvExport";
import {
  buildPitchSlidePlan,
  fetchPublicPitchPayload,
  fmtPitchNum,
  fmtPitchPct,
  resolveDeckAccentHex,
  type PitchPayload,
  type PitchPhoto,
  type PitchSlideDescriptor,
} from "./pitchDeckTypes";

const muted = "var(--recap-muted, #5c6154)";
const ink = "var(--recap-text, #14160f)";
const border = "var(--recap-border, #e2e4d8)";
const okInk = "#2b4c08";
const okBg = "#ebf3e1";
const okBorder = "rgba(43, 76, 8, 0.24)";
const warnInk = "#a8340f";

function sectionLabel(section: string): string {
  if (section === "liked") return "What shoppers loved";
  if (section === "asked") return "Shopper questions";
  if (section === "passed") return "Objections noted";
  return "Shopper feedback";
}

function buildPitchGalleryItems(
  photos: ReadonlyArray<PitchPhoto>,
): SharedPhotoGalleryItem[] {
  const categories = new Set(
    photos.map((p) => (p.category || "").trim()).filter(Boolean),
  );
  const stores = new Set(
    photos.map((p) => (p.store || "").trim()).filter(Boolean),
  );
  const retailers = new Set(
    photos.map((p) => (p.retailer || "").trim()).filter(Boolean),
  );

  return photos.map((p) => {
    let group = "In-store proof";
    if (categories.size >= 2) {
      group = (p.category || "").trim() || "In-store proof";
    } else if (stores.size >= 2) {
      group = (p.store || "").trim() || (p.retailer || "").trim() || "In-store proof";
    } else if (retailers.size >= 2) {
      group = (p.retailer || "").trim() || "In-store proof";
    } else {
      group =
        (p.category || "").trim() ||
        (p.store || "").trim() ||
        (p.retailer || "").trim() ||
        "In-store proof";
    }

    return {
      id: p.id,
      url: p.url,
      title: p.store || p.retailer || "Verified retail door",
      caption: p.caption || p.store || p.retailer || undefined,
      group,
      meta: [p.market, p.eventDate].filter(Boolean).join(" · ") || undefined,
    };
  });
}

function MiniSlidePreview({
  slide,
  accentHex,
  coverImageUrl,
  shelfConceptImageUrl,
}: {
  slide: PitchSlideDescriptor;
  accentHex: string;
  coverImageUrl?: string | null;
  shelfConceptImageUrl?: string | null;
}) {
  if (slide.id.startsWith("photos-") && "photos" in slide) {
    const thumbs = slide.photos.slice(0, 3);
    return (
      <div className="grid grid-cols-3 gap-1 h-10">
        {thumbs.map((p, idx) => (
          <img
            key={p.id || `${p.url}-${idx}`}
            src={p.url}
            alt=""
            loading="lazy"
            className="w-full h-full object-cover rounded-[4px]"
            style={{ background: "#eeefe8" }}
          />
        ))}
      </div>
    );
  }

  if (slide.id === "cover") {
    if (coverImageUrl) {
      return (
        <div className="grid grid-cols-12 gap-1.5 h-10 items-center">
          <div className="col-span-7 space-y-1.5">
            <div
              className="h-2 w-full rounded-sm"
              style={{ background: "#14160f", opacity: 0.85 }}
            />
            <div
              className="h-1.5 w-3/4 rounded-sm"
              style={{ background: "#c8ccbe" }}
            />
            <div className="grid grid-cols-4 gap-0.5 pt-0.5">
              {[0, 1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-2 rounded-[2px]"
                  style={{
                    background: n === 3 ? accentHex : "#eeefe8",
                    opacity: n === 3 ? 0.85 : 1,
                  }}
                />
              ))}
            </div>
          </div>
          <div className="col-span-5 h-full rounded-[4px] overflow-hidden bg-[#14160f]">
            <img
              src={coverImageUrl}
              alt=""
              loading="lazy"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      );
    }
    return (
      <div className="space-y-1.5 h-10 flex flex-col justify-center">
        <div
          className="h-2 w-4/5 rounded-sm"
          style={{ background: "#14160f", opacity: 0.85 }}
        />
        <div
          className="h-1.5 w-3/5 rounded-sm"
          style={{ background: "#c8ccbe" }}
        />
        <div className="grid grid-cols-4 gap-1 pt-0.5">
          {[0, 1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-2.5 rounded-[3px]"
              style={{
                background: n === 3 ? accentHex : "#eeefe8",
                opacity: n === 3 ? 0.85 : 1,
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (slide.id === "halo") {
    const bars = [38, 92, 68, 56, 50];
    return (
      <div className="flex items-end gap-1 h-10 px-1 pt-1">
        {bars.map((h, i) => (
          <div
            key={i}
            className="flex-1 rounded-t-[2px]"
            style={{
              height: `${h}%`,
              background: i === 0 ? "#c8ccbe" : accentHex,
              opacity: i === 0 ? 0.85 : 0.85,
            }}
          />
        ))}
      </div>
    );
  }

  if (slide.id === "shelf") {
    return (
      <div className="space-y-2 h-10 flex flex-col justify-center">
        <div className="h-2 w-full rounded-full overflow-hidden" style={{ background: "#e5e7dd" }}>
          <div className="h-full w-[88%] rounded-full" style={{ background: okInk }} />
        </div>
        <div className="h-2 w-full rounded-full overflow-hidden" style={{ background: "#e5e7dd" }}>
          <div className="h-full w-[78%] rounded-full" style={{ background: accentHex }} />
        </div>
      </div>
    );
  }

  if (slide.id === "merchandising") {
    return (
      <div className="grid grid-cols-2 gap-1 h-10 items-center">
        <div
          className="h-full rounded-[4px] p-1 flex flex-col justify-end gap-0.5"
          style={{ background: okBg, border: `1px solid ${okBorder}` }}
        >
          <div className="h-2 w-3/4 rounded-sm" style={{ background: okInk }} />
          <div className="h-1 w-1/2 rounded-sm" style={{ background: accentHex }} />
        </div>
        <div
          className="h-full rounded-[4px] overflow-hidden grid grid-cols-2"
          style={{ border: "1px solid #e2e4d8" }}
        >
          <div style={{ background: "#d4d7cb" }} />
          <div style={{ background: accentHex, opacity: 0.85 }} />
        </div>
      </div>
    );
  }

  if (slide.id === "shelf-concept") {
    if (shelfConceptImageUrl) {
      return (
        <div className="h-10 w-full rounded-[4px] overflow-hidden bg-[#14160f]">
          <img
            src={shelfConceptImageUrl}
            alt=""
            loading="lazy"
            className="w-full h-full object-cover"
          />
        </div>
      );
    }
    return (
      <div className="space-y-1.5 h-10 flex flex-col justify-center">
        <div className="h-2.5 w-full rounded-[3px]" style={{ background: accentHex, opacity: 0.7 }} />
        <div className="h-2 w-full rounded-[3px]" style={{ background: "#d4d7cb" }} />
        <div className="h-1.5 w-3/4 rounded-[3px]" style={{ background: "#e2e4d8" }} />
      </div>
    );
  }

  if (slide.id === "footprint") {
    return (
      <div className="grid grid-cols-12 gap-1.5 h-10 items-center">
        <div
          className="col-span-7 h-full rounded-[4px] p-1 grid grid-cols-3 gap-0.5"
          style={{ background: "#f4f5ef", border: "1px solid #e2e4d8" }}
        >
          {[0.3, 0.85, 0.45, 0.65, 0.9, 0.25].map((op, i) => (
            <div
              key={i}
              className="rounded-[2px]"
              style={{ background: accentHex, opacity: op }}
            />
          ))}
        </div>
        <div className="col-span-5 space-y-1">
          <div className="h-1.5 w-full rounded-sm" style={{ background: "#d4d7cb" }} />
          <div className="h-1.5 w-4/5 rounded-sm" style={{ background: "#e2e4d8" }} />
          <div className="h-1.5 w-3/5 rounded-sm" style={{ background: "#e2e4d8" }} />
        </div>
      </div>
    );
  }

  if (slide.id === "kpis" || slide.id === "stores") {
    return (
      <div className="grid grid-cols-2 gap-1 h-10">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-[4px] p-1 flex flex-col justify-center gap-0.5"
            style={{ background: "#f4f5ef", border: "1px solid #e2e4d8" }}
          >
            <div
              className="h-1 w-2/3 rounded-sm"
              style={{ background: i === 0 ? accentHex : "#14160f", opacity: 0.7 }}
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-1.5 h-10 flex flex-col justify-center">
      <div className="h-1.5 w-full rounded-sm" style={{ background: "#d4d7cb" }} />
      <div className="h-1.5 w-5/6 rounded-sm" style={{ background: "#e2e4d8" }} />
      <div className="h-1.5 w-2/3 rounded-sm" style={{ background: "#e2e4d8" }} />
    </div>
  );
}

/**
 * Canva-inspired horizontal bottom slide-thumbnail filmstrip for Deck mode.
 */
export function PitchSlideFilmstrip({
  slides,
  activeSlide,
  onSelect,
  accentHex,
  coverImageUrl,
  shelfConceptImageUrl,
  presenting = false,
  onTogglePresent,
}: {
  slides: ReadonlyArray<PitchSlideDescriptor>;
  activeSlide: number;
  onSelect: (index: number) => void;
  accentHex: string;
  coverImageUrl?: string | null;
  shelfConceptImageUrl?: string | null;
  presenting?: boolean;
  onTogglePresent?: () => void;
}) {
  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const clamped = Math.min(Math.max(0, activeSlide), Math.max(0, slides.length - 1));
  const current = slides[clamped];

  useEffect(() => {
    const el = cardRefs.current[clamped];
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({
        behavior: "smooth",
        inline: "nearest",
        block: "nearest",
      });
    }
  }, [clamped]);

  if (slides.length <= 1) return null;

  return (
    <nav
      aria-label="Slide filmstrip"
      className="no-print print:hidden rounded-2xl p-3 space-y-2.5"
      style={{
        background: "#ffffff",
        border: `1px solid ${border}`,
        boxShadow: "0 1px 3px rgba(20,22,15,0.04)",
      }}
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="mono text-[11px] font-semibold tab-num shrink-0"
            style={{ color: ink }}
          >
            {clamped + 1} / {slides.length}
          </span>
          {current ? (
            <span
              className="text-xs font-medium truncate"
              style={{ color: muted }}
            >
              {current.title}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className="hidden sm:inline mono text-[10px]"
            style={{ color: muted }}
          >
            Use ← → keys
          </span>
          {onTogglePresent ? (
            <button
              type="button"
              onClick={onTogglePresent}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition hover:opacity-85 active:scale-[0.98] cursor-pointer"
              style={{
                background: presenting ? "#14160f" : "#f6f6f2",
                color: presenting ? "#ffffff" : ink,
                border: `1px solid ${presenting ? "#14160f" : border}`,
              }}
            >
              {presenting ? (
                <Minimize2 size={12} strokeWidth={2} aria-hidden="true" />
              ) : (
                <Maximize2 size={12} strokeWidth={2} aria-hidden="true" />
              )}
              <span>{presenting ? "Exit" : "Present"}</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Previous slide"
          disabled={clamped <= 0}
          onClick={() => onSelect(Math.max(0, clamped - 1))}
          className="inline-flex items-center justify-center w-8 h-8 rounded-full shrink-0 disabled:opacity-35 cursor-pointer transition hover:opacity-85"
          style={{
            background: "#f6f6f2",
            border: `1px solid ${border}`,
            color: ink,
          }}
        >
          <ChevronLeft size={15} />
        </button>

        <div
          role="tablist"
          aria-label="Deck slides"
          className="flex items-stretch gap-2.5 overflow-x-auto py-1 px-0.5 flex-1 min-w-0"
        >
          {slides.map((s, idx) => {
            const active = idx === clamped;
            return (
              <button
                key={s.id}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={active}
                aria-current={active ? "step" : undefined}
                onClick={() => onSelect(idx)}
                className="shrink-0 w-[156px] sm:w-[168px] rounded-xl overflow-hidden text-left transition cursor-pointer flex flex-col focus:outline-none"
                style={{
                  background: "#ffffff",
                  border: active ? "2px solid #14160f" : "1px solid #e2e4d8",
                  boxShadow: active
                    ? "0 0 0 2px rgba(20, 22, 15, 0.14)"
                    : "0 1px 2px rgba(20, 22, 15, 0.03)",
                }}
              >
                <div className="h-1 w-full shrink-0" style={{ background: accentHex }} />
                <div className="p-2 flex-1 flex flex-col justify-between gap-2">
                  <MiniSlidePreview
                    slide={s}
                    accentHex={accentHex}
                    coverImageUrl={coverImageUrl}
                    shelfConceptImageUrl={shelfConceptImageUrl}
                  />
                  <div className="flex items-baseline justify-between gap-1.5">
                    <span
                      className="text-[11px] font-semibold truncate"
                      style={{ color: active ? ink : muted }}
                    >
                      {s.label}
                    </span>
                    <span
                      className="mono text-[10px] tab-num shrink-0"
                      style={{ color: active ? ink : muted }}
                    >
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-label="Next slide"
          disabled={clamped >= slides.length - 1}
          onClick={() => onSelect(Math.min(slides.length - 1, clamped + 1))}
          className="inline-flex items-center justify-center w-8 h-8 rounded-full shrink-0 disabled:opacity-35 cursor-pointer transition hover:opacity-85"
          style={{
            background: "#f6f6f2",
            border: `1px solid ${border}`,
            color: ink,
          }}
        >
          <ChevronRight size={15} />
        </button>
      </div>
    </nav>
  );
}

/**
 * Public, no-login Retail Buyer QBR / Line-Review Deck (`/pitch/:token`).
 * Renders a co-branded 6–8 slide interactive web presentation (plus print/scroll
 * view), US choropleth activation footprint map, 2–4 week post-demo POS lift
 * halo, OSA / shelf compliance, AI-distilled shopper voice, curated shelf
 * photos with lightbox, and native `.pptx` + PDF downloads.
 */
const PublicPitch: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  const initialViewParam = searchParams.get("view");
  const autoPrint = searchParams.get("print") === "1";
  const autoPrintedRef = useRef(false);
  const [data, setData] = useState<PitchPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [passcode, setPasscode] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const moreContainerRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [viewMode, setViewMode] = useState<"readout" | "deck" | "scroll">(() =>
    initialViewParam === "readout"
      ? "readout"
      : initialViewParam === "scroll"
        ? "scroll"
        : "deck",
  );
  const [activeSlide, setActiveSlide] = useState(0);
  const [merchPairIdx, setMerchPairIdx] = useState(0);
  const [exportingPptx, setExportingPptx] = useState(false);
  const [pptxNotice, setPptxNotice] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);
  const deckStageRef = useRef<HTMLDivElement | null>(null);
  const deckSwipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const enteredFullscreenRef = useRef(false);

  useDismissableLayer(moreOpen, () => setMoreOpen(false), moreContainerRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  useEffect(() => {
    return () => {
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const prev = root.getAttribute("data-theme");
    root.setAttribute("data-theme", "spark-v2");
    return () => {
      if (prev) root.setAttribute("data-theme", prev);
      else root.removeAttribute("data-theme");
    };
  }, []);

  const load = useCallback(
    (code?: string) => {
      if (!token) {
        setLoading(false);
        setError("This link isn't valid. Double-check it or ask for a new one.");
        return;
      }
      setLoading(true);
      fetchPublicPitchPayload(token, code)
        .then(({ status, payload }) => {
          if (!payload) {
            setError(
              "This link isn't valid. Double-check it or ask for a new one.",
            );
            setData(null);
            return;
          }
          if (status === 403 && payload.error === "passcode_required") {
            setError("Incorrect passcode. Try again.");
            setData((prev) => prev ?? { locked: true, requiresPasscode: true });
            return;
          }
          if (status < 200 || status >= 300) {
            setError(
              status === 410
                ? "This Buyer Pitch Deck has expired. Ask for a fresh link."
                : status === 403
                  ? "This Buyer Pitch Deck link has been revoked."
                  : payload.message ||
                    "This link isn't valid. Double-check it or ask for a new one.",
            );
            setData(null);
            return;
          }
          setError(null);
          setData(payload);
          setActiveSlide(0);
        })
        .catch(() => {
          setError(
            "We couldn't reach the server. Check your connection and try again.",
          );
          setData(null);
        })
        .finally(() => {
          setLoading(false);
          setUnlocking(false);
        });
    },
    [token],
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const css = data?.brand?.cssVariables;
    if (!css || typeof css !== "object") return;
    const root = document.documentElement;
    const applied: string[] = [];
    for (const [key, value] of Object.entries(css)) {
      if (typeof value === "string" && key.startsWith("--")) {
        root.style.setProperty(key, value);
        applied.push(key);
      }
    }
    return () => {
      for (const key of applied) root.style.removeProperty(key);
    };
  }, [data?.brand?.cssVariables]);

  const slides = useMemo(
    () => (data && !data.locked ? buildPitchSlidePlan(data) : []),
    [data],
  );

  useEffect(() => {
    if (!autoPrint || autoPrintedRef.current || loading || !data || data.locked) {
      return;
    }
    autoPrintedRef.current = true;
    const t = window.setTimeout(() => {
      window.print();
    }, 350);
    return () => window.clearTimeout(t);
  }, [autoPrint, loading, data]);

  useEffect(() => {
    if (
      viewMode !== "deck" ||
      slides.length <= 1 ||
      lightboxIndex !== null ||
      galleryOpen
    ) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        setActiveSlide((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        setActiveSlide((i) => Math.max(0, i - 1));
      } else if (e.key === "Escape" && presenting) {
        e.preventDefault();
        setPresenting(false);
        if (typeof document !== "undefined" && document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => {});
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewMode, slides.length, lightboxIndex, galleryOpen, presenting]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && enteredFullscreenRef.current) {
        enteredFullscreenRef.current = false;
        setPresenting(false);
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    if (viewMode !== "deck" && presenting) {
      setPresenting(false);
      if (typeof document !== "undefined" && document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => {});
      }
    }
  }, [viewMode, presenting]);

  const handleTogglePresent = useCallback(() => {
    if (presenting) {
      enteredFullscreenRef.current = false;
      setPresenting(false);
      if (typeof document !== "undefined" && document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => {});
      }
      return;
    }
    setPresenting(true);
    const stageEl = deckStageRef.current;
    if (stageEl && typeof stageEl.requestFullscreen === "function") {
      void stageEl
        .requestFullscreen()
        .then(() => {
          enteredFullscreenRef.current = true;
        })
        .catch(() => {
          // Graceful full-viewport presentation fallback when Fullscreen API is unavailable
          enteredFullscreenRef.current = false;
        });
    }
  }, [presenting]);

  const handleCopyLink = useCallback(async () => {
    const shareUrl =
      typeof window !== "undefined" ? window.location.href : "";
    try {
      if (
        shareUrl &&
        typeof navigator !== "undefined" &&
        navigator.clipboard
      ) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopiedLink(true);
      if (copyTimerRef.current != null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedLink(false);
      }, 1800);
    } catch {
      // Clipboard blocked
    }
  }, []);

  const handleDownloadPptx = async () => {
    if (!data || exportingPptx) return;
    setExportingPptx(true);
    setPptxNotice(null);
    try {
      const count = await downloadBuyerDeckPptx(data);
      setPptxNotice(`Downloaded ${count}-slide PowerPoint (.pptx).`);
      window.setTimeout(() => setPptxNotice(null), 3500);
    } catch {
      setPptxNotice("Could not generate PowerPoint right now. Try Save PDF.");
    } finally {
      setExportingPptx(false);
    }
  };

  if (loading && !data) {
    return (
      <RecapDocument page>
        <main
          className="recap-doc-body space-y-6"
          aria-busy="true"
          aria-label="Loading Buyer Pitch Deck"
        >
          <div className="space-y-2.5 pt-1">
            <div
              className="skeleton-block rounded-md"
              style={{ height: 12, width: "min(36%, 180px)" }}
            />
            <div
              className="skeleton-block rounded-lg"
              style={{ height: 34, width: "min(62%, 400px)" }}
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-2xl p-4 space-y-2"
                style={{
                  background: "#ffffff",
                  border: `1px solid ${border}`,
                }}
              >
                <div
                  className="skeleton-block rounded"
                  style={{ height: 11, width: 72 }}
                />
                <div
                  className="skeleton-block rounded"
                  style={{ height: 28, width: 64 }}
                />
              </div>
            ))}
          </div>
          <div
            className="rounded-[1.5rem] p-1.5"
            style={{
              background: "rgba(20, 22, 15, 0.035)",
              border: `1px solid ${border}`,
            }}
          >
            <div
              className="rounded-[1.125rem] p-6 space-y-4"
              style={{ background: "#ffffff" }}
            >
              <div
                className="skeleton-block rounded-lg w-full"
                style={{ height: 220 }}
              />
              <div className="grid grid-cols-3 gap-3">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="skeleton-block rounded-xl"
                    style={{ aspectRatio: "4 / 3" }}
                  />
                ))}
              </div>
            </div>
          </div>
        </main>
      </RecapDocument>
    );
  }

  if (error && !data) {
    return (
      <PublicDeadLink
        eyebrow="Buyer Pitch Deck"
        title="This link isn't available"
        message={error}
      />
    );
  }

  const brandDisplayName = data?.brandName || data?.brand?.name || null;

  if (data?.locked || (data?.requiresPasscode && !data.kpis)) {
    return (
      <RecapDocument page brandName={brandDisplayName} status="Buyer deck">
        <main className="recap-doc-body max-w-md mx-auto space-y-4">
          <p
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: muted }}
          >
            {brandDisplayName || "Brand"} · Buyer Pitch Deck
          </p>
          <h1
            className="display text-2xl font-bold"
            style={{ color: ink, letterSpacing: "-0.025em" }}
          >
            {data.title || "Buyer Pitch Deck"}
          </h1>
          {data.subtitle ? (
            <p style={{ color: muted }}>{data.subtitle}</p>
          ) : null}
          <p className="text-sm" style={{ color: muted }}>
            This deck is passcode-protected. Enter the code from your brand
            contact to view the slides, POS lift halo, and store photos.
          </p>
          {error ? (
            <p className="text-sm font-medium" style={{ color: "#9c2d14" }}>
              {error}
            </p>
          ) : null}
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              setUnlocking(true);
              load(passcode);
            }}
          >
            <input
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Passcode"
              className="w-full px-3 py-2.5 rounded-lg border text-sm"
              style={{
                borderColor: border,
                color: ink,
                background: "#ffffff",
              }}
              autoComplete="current-password"
            />
            <button
              type="submit"
              disabled={unlocking || passcode.trim().length < 4}
              className="w-full px-4 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50"
              style={{
                background: ink,
                color: "#ffffff",
                border: `1px solid ${ink}`,
              }}
            >
              {unlocking ? "Unlocking…" : "Unlock deck"}
            </button>
          </form>
        </main>
      </RecapDocument>
    );
  }

  if (!data) {
    return (
      <PublicDeadLink
        eyebrow="Buyer Pitch Deck"
        title="This link isn't available"
        message={
          error ||
          "This link isn't valid. Double-check it or ask for a new one."
        }
      />
    );
  }

  const kpis = data.kpis || {};
  const photos = data.photos || [];
  const sellStory = (data.sellStory || data.introNote || "").trim();
  const accentHex = resolveDeckAccentHex(data);
  const scopeLabel = [data.retailerFilter, data.marketFilter]
    .filter(Boolean)
    .join(" · ");
  const periodLabel =
    data.periodStart && data.periodEnd
      ? `${data.periodStart} → ${data.periodEnd}`
      : "";

  const lightbox: PhotoLightboxItem[] = photos.map((p) => {
    const store = (p.store || p.retailer || "").trim();
    const secondary = [store, p.category].filter(Boolean).join(" · ");
    const sellCaption = (p.caption || "").trim();
    let caption = sellCaption;
    if (sellCaption && secondary) {
      const alreadyNamesStore =
        !!store && sellCaption.toLowerCase().includes(store.toLowerCase());
      caption = alreadyNamesStore
        ? sellCaption
        : `${sellCaption} · ${secondary}`;
    } else if (!sellCaption) {
      caption = secondary;
    }
    return {
      url: p.url,
      caption,
      name: store || p.category || undefined,
    };
  });
  const galleryPhotos = buildPitchGalleryItems(photos);

  const winningSkus = data.winningSkus || [];
  const totalVisitsNum = Number(kpis.totalVisits || 0);
  const totalSamplesNum = Number(kpis.totalSamplesDistributed || 0);
  const repUnitsNum = Number(kpis.repObservedUnits || 0);
  const unitsPerDemoVal =
    kpis.unitsPerDemo != null
      ? Number(kpis.unitsPerDemo)
      : totalVisitsNum > 0
        ? Math.round((repUnitsNum / totalVisitsNum) * 10) / 10
        : null;
  const conversionPctVal =
    kpis.conversionPct != null
      ? Number(kpis.conversionPct)
      : totalSamplesNum > 0 && repUnitsNum > 0 && repUnitsNum <= totalSamplesNum
        ? Math.round((repUnitsNum / totalSamplesNum) * 1000) / 10
        : null;

  const kpiItems: RecapKpiItem[] = [
    { label: "Verified doors", value: fmtPitchNum(kpis.storesActivated) },
    { label: "Demos completed", value: fmtPitchNum(kpis.totalVisits) },
    {
      label: "Units / demo",
      value: unitsPerDemoVal != null ? `${unitsPerDemoVal}` : "—",
      glow: true,
    },
    {
      label: "Conversion",
      value: conversionPctVal != null ? fmtPitchPct(conversionPctVal) : "—",
    },
    {
      label: "Samples handed out",
      value: fmtPitchNum(kpis.totalSamplesDistributed),
    },
    {
      label: "Units sold",
      value: fmtPitchNum(kpis.repObservedUnits),
    },
  ];
  if (kpis.adjustedRegisterUnits != null) {
    kpiItems.push({
      label: "Register POS units",
      value: fmtPitchNum(kpis.adjustedRegisterUnits),
    });
  }
  if (kpis.samplingLiftPct != null) {
    kpiItems.push({
      label: "POS lift",
      value: fmtPitchPct(kpis.samplingLiftPct, true),
    });
  }

  if (data.includeCosts) {
    kpiItems.push(
      {
        label: "Supported spend",
        value:
          kpis.totalSupportedCost != null
            ? `$${fmtPitchNum(kpis.totalSupportedCost)}`
            : "—",
      },
      {
        label: "Cost / unit sold",
        value:
          kpis.costPerUnitSold != null
            ? `$${fmtPitchNum(kpis.costPerUnitSold)}`
            : "—",
      },
    );
  }

  const clampedSlide = Math.min(activeSlide, Math.max(0, slides.length - 1));

  const renderSlideCard = (slide: PitchSlideDescriptor, idx: number) => {
    const isHiddenInDeck = viewMode === "deck" && idx !== clampedSlide;
    return (
      <section
        key={slide.id}
        aria-label={slide.title}
        className={`rounded-2xl overflow-hidden transition ${
          isHiddenInDeck ? "hidden print:block" : "block"
        } print:break-after-page`}
        style={{
          background: "#ffffff",
          border: `1px solid ${border}`,
          boxShadow: "0 1px 3px rgba(20,22,15,0.04)",
        }}
      >
        <div className="h-1.5 w-full" style={{ background: accentHex }} />

        <div className="p-6 sm:p-8 space-y-6">
          {slide.id === "cover" ? (
            <div className="space-y-6">
              {data.brand?.pitchCoverImageUrl ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                  <div className="lg:col-span-7 space-y-4">
                    <div className="space-y-2.5">
                      <p
                        className="mono text-[11px] font-semibold uppercase tracking-widest"
                        style={{ color: muted }}
                      >
                        {brandDisplayName || "Brand"} · Retail Buyer QBR
                        {data.buyerName ? ` · Prepared for ${data.buyerName}` : ""}
                      </p>
                      <h1
                        className="editorial-serif text-3xl sm:text-4xl font-medium"
                        style={{
                          color: ink,
                          letterSpacing: "-0.02em",
                          lineHeight: 1.08,
                        }}
                      >
                        {data.title || "Buyer Pitch Deck"}
                      </h1>
                      {data.subtitle ? (
                        <p className="text-base sm:text-lg" style={{ color: muted }}>
                          {data.subtitle}
                        </p>
                      ) : null}
                      <p className="text-sm tab-num" style={{ color: muted }}>
                        {[periodLabel, scopeLabel].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    {sellStory ? (
                      <div
                        className="rounded-xl p-4"
                        style={{
                          background: "#f8f8f4",
                          border: `1px solid ${border}`,
                        }}
                      >
                        <p
                          className="text-sm sm:text-[15px] leading-relaxed"
                          style={{ color: ink }}
                        >
                          {sellStory}
                        </p>
                      </div>
                    ) : null}
                  </div>
                  <div className="lg:col-span-5 space-y-2">
                    <div
                      data-testid="public-pitch-deck-cover-hero"
                      className="aspect-[16/9] w-full rounded-xl overflow-hidden editorial-photo-frame"
                      style={{
                        background: "#14160f",
                        border: `1px solid ${border}`,
                        boxShadow: "0 8px 24px -14px rgba(20, 22, 15, 0.25)",
                      }}
                    >
                      <img
                        src={data.brand.pitchCoverImageUrl}
                        alt={`${brandDisplayName || "Brand"} buyer pitch cover`}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    {data.brand.pitchCoverNote ? (
                      <p className="text-xs leading-snug" style={{ color: muted }}>
                        {data.brand.pitchCoverNote}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : (
                <>
                  <div className="space-y-2.5">
                    <p
                      className="mono text-[11px] font-semibold uppercase tracking-widest"
                      style={{ color: muted }}
                    >
                      {brandDisplayName || "Brand"} · Retail Buyer QBR
                      {data.buyerName ? ` · Prepared for ${data.buyerName}` : ""}
                    </p>
                    <h1
                      className="editorial-serif text-3xl sm:text-5xl font-medium"
                      style={{
                        color: ink,
                        letterSpacing: "-0.02em",
                        lineHeight: 1.08,
                      }}
                    >
                      {data.title || "Buyer Pitch Deck"}
                    </h1>
                    {data.subtitle ? (
                      <p className="text-lg" style={{ color: muted }}>
                        {data.subtitle}
                      </p>
                    ) : null}
                    <p className="text-sm tab-num" style={{ color: muted }}>
                      {[periodLabel, scopeLabel].filter(Boolean).join(" · ")}
                    </p>
                  </div>

                  {sellStory ? (
                    <div
                      className="rounded-xl p-5"
                      style={{
                        background: "#f8f8f4",
                        border: `1px solid ${border}`,
                      }}
                    >
                      <p
                        className="text-[15px] sm:text-base leading-relaxed"
                        style={{ color: ink }}
                      >
                        {sellStory}
                      </p>
                    </div>
                  ) : null}
                </>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                {[
                  { label: "Visits", value: fmtPitchNum(kpis.totalVisits) },
                  {
                    label: "Stores activated",
                    value: fmtPitchNum(kpis.storesActivated),
                  },
                  {
                    label: "Samples handed out",
                    value: fmtPitchNum(kpis.totalSamplesDistributed),
                  },
                  kpis.samplingLiftPct != null
                    ? {
                        label: "Matched POS lift",
                        value: fmtPitchPct(kpis.samplingLiftPct, true),
                        accent: true,
                      }
                    : {
                        label: "Rep-observed units",
                        value: fmtPitchNum(kpis.repObservedUnits),
                        accent: true,
                      },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl p-4"
                    style={{
                      background: "#fafaf6",
                      border: `1px solid ${border}`,
                    }}
                  >
                    <p
                      className="mono text-[10px] font-semibold uppercase tracking-wider"
                      style={{ color: muted }}
                    >
                      {stat.label}
                    </p>
                    <p
                      className="display text-2xl sm:text-3xl font-bold mt-1 tab-num"
                      style={{ color: stat.accent ? okInk : ink }}
                    >
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p
                    className="mono text-[10px] font-semibold uppercase tracking-widest"
                    style={{ color: muted }}
                  >
                    {brandDisplayName || "Brand"} · {slide.label}
                    {data.deckType === "post_wave_followup" ? " · Post-Wave Follow-Up" : ""}
                  </p>
                  <h2
                    className="display text-2xl font-bold mt-1"
                    style={{ color: ink, letterSpacing: "-0.025em" }}
                  >
                    {slide.title}
                  </h2>
                </div>
                {slide.id.startsWith("photos-") && photos.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setGalleryOpen(true)}
                    className="no-print print:hidden px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                    style={{
                      background: "#ffffff",
                      border: `1px solid ${border}`,
                      color: ink,
                    }}
                  >
                    View all {photos.length} photos
                  </button>
                ) : null}
              </div>

              {(() => {
                const noteKey = slide.id.startsWith("photos-") ? "photos" : slide.id;
                const customNote = data.slideConfig?.slideNotes?.[noteKey]?.trim();
                return customNote ? (
                  <p
                    className="text-sm rounded-xl px-4 py-2.5 m-0"
                    style={{
                      background: okBg,
                      color: okInk,
                      border: `1px solid ${okBorder}`,
                    }}
                  >
                    {customNote}
                  </p>
                ) : null;
              })()}

              {slide.id === "kpis" ? (
                <div className="space-y-6">
                  <RecapKpiStrip items={kpiItems} />
                  {(data.retailerBreakdown || []).length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr
                            style={{
                              color: muted,
                              borderBottom: `1px solid ${border}`,
                            }}
                          >
                            <th className="py-2 pr-3 font-semibold">
                              Retailer Banner
                            </th>
                            <th className="py-2 px-3 text-right font-semibold">
                              Doors
                            </th>
                            <th className="py-2 px-3 text-right font-semibold">
                              Visits
                            </th>
                            <th className="py-2 px-3 text-right font-semibold">
                              Samples
                            </th>
                            <th className="py-2 px-3 text-right font-semibold">
                              Rep Units
                            </th>
                            <th className="py-2 px-3 text-right font-semibold">
                              Register POS
                            </th>
                            {data.includeCosts ? (
                              <th className="py-2 pl-3 text-right font-semibold">
                                Cost / Unit
                              </th>
                            ) : null}
                          </tr>
                        </thead>
                        <tbody>
                          {(data.retailerBreakdown || []).map((row, rIdx) => (
                            <tr
                              key={`${row.retailerBanner}-${rIdx}`}
                              style={{ borderBottom: `1px solid ${border}` }}
                            >
                              <td
                                className="py-2.5 pr-3 font-semibold"
                                style={{ color: ink }}
                              >
                                {row.retailerBanner || "Retailer"}
                              </td>
                              <td className="py-2.5 px-3 text-right tab-num">
                                {fmtPitchNum(row.storesCount)}
                              </td>
                              <td className="py-2.5 px-3 text-right tab-num">
                                {fmtPitchNum(row.visits)}
                              </td>
                              <td className="py-2.5 px-3 text-right tab-num">
                                {fmtPitchNum(row.samplesDistributed)}
                              </td>
                              <td className="py-2.5 px-3 text-right tab-num font-semibold">
                                {fmtPitchNum(row.repObservedUnits)}
                              </td>
                              <td className="py-2.5 px-3 text-right tab-num">
                                {row.adjustedRegisterUnits != null
                                  ? fmtPitchNum(row.adjustedRegisterUnits)
                                  : "—"}
                              </td>
                              {data.includeCosts ? (
                                <td className="py-2.5 pl-3 text-right tab-num">
                                  {row.costPerUnitSold != null
                                    ? `$${row.costPerUnitSold}`
                                    : "—"}
                                </td>
                              ) : null}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {slide.id === "footprint" && data.footprint ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <div
                    className="lg:col-span-7 rounded-xl p-3"
                    style={{ border: `1px solid ${border}`, background: "#ffffff" }}
                  >
                    <PitchFootprintMap
                      states={data.footprint.states || []}
                      accentHex={accentHex}
                    />
                    <p
                      className="text-xs mt-2 px-1 tab-num"
                      style={{ color: muted }}
                    >
                      {data.footprint.statesCount}{" "}
                      {data.footprint.statesCount === 1 ? "state" : "states"} ·{" "}
                      {data.footprint.marketsCount}{" "}
                      {data.footprint.marketsCount === 1 ? "market" : "markets"}{" "}
                      activated · Hover any shaded state for totals
                    </p>
                  </div>
                  <div className="lg:col-span-5 space-y-3">
                    <p
                      className="mono text-[10px] font-semibold uppercase tracking-wider"
                      style={{ color: muted }}
                    >
                      Active states & markets
                    </p>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr
                            style={{
                              color: muted,
                              borderBottom: `1px solid ${border}`,
                            }}
                          >
                            <th className="py-1.5 pr-2 font-semibold">State</th>
                            <th className="py-1.5 px-2 text-right font-semibold">
                              Doors
                            </th>
                            <th className="py-1.5 px-2 text-right font-semibold">
                              Visits
                            </th>
                            <th className="py-1.5 px-2 text-right font-semibold">
                              Samples
                            </th>
                            <th className="py-1.5 pl-2 text-right font-semibold">
                              Units
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {(data.footprint.states || [])
                            .slice(0, 10)
                            .map((st) => (
                              <tr
                                key={st.state}
                                style={{ borderBottom: `1px solid ${border}` }}
                              >
                                <td
                                  className="py-2 pr-2 font-semibold"
                                  style={{ color: ink }}
                                >
                                  {st.state}
                                </td>
                                <td className="py-2 px-2 text-right tab-num">
                                  {fmtPitchNum(st.stores)}
                                </td>
                                <td className="py-2 px-2 text-right tab-num">
                                  {fmtPitchNum(st.visits)}
                                </td>
                                <td className="py-2 px-2 text-right tab-num">
                                  {fmtPitchNum(st.samples)}
                                </td>
                                <td className="py-2 pl-2 text-right tab-num font-semibold">
                                  {fmtPitchNum(st.registerUnits ?? st.repUnits)}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : null}

              {slide.id === "halo" ? (
                data.posHalo?.available && data.posHalo.weeks.length > 0 ? (
                  <div className="space-y-5">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {[
                        {
                          label: "Pre-demo baseline",
                          value:
                            data.posHalo.baselineAvgUnits != null
                              ? `${data.posHalo.baselineAvgUnits} u/wk`
                              : "—",
                        },
                        {
                          label: "Demo week lift",
                          value: fmtPitchPct(data.posHalo.demoWeekLiftPct, true),
                          highlight: true,
                        },
                        {
                          label: "2–4 wk post-demo halo",
                          value: fmtPitchPct(data.posHalo.postDemoHaloPct, true),
                          highlight: true,
                        },
                        {
                          label: "Matched POS doors",
                          value: fmtPitchNum(data.posHalo.matchedStores),
                        },
                      ].map((m) => (
                        <div
                          key={m.label}
                          className="rounded-xl p-3.5"
                          style={{
                            border: `1px solid ${border}`,
                            background: "#fafaf6",
                          }}
                        >
                          <p
                            className="mono text-[10px] font-semibold uppercase tracking-wider"
                            style={{ color: muted }}
                          >
                            {m.label}
                          </p>
                          <p
                            className="display text-xl sm:text-2xl font-bold mt-1 tab-num"
                            style={{ color: m.highlight ? okInk : ink }}
                          >
                            {m.value}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div
                      className="rounded-xl p-5 space-y-4"
                      style={{
                        border: `1px solid ${border}`,
                        background: "#fafaf6",
                      }}
                    >
                      <p className="text-xs font-medium" style={{ color: muted }}>
                        Average matched register units per store-SKU-week
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 items-end min-h-[190px] pt-4">
                        {(() => {
                          const maxVal = Math.max(
                            1,
                            ...data.posHalo.weeks.map((w) => w.avgUnits),
                          );
                          return data.posHalo.weeks.map((w) => {
                            const pct = Math.max(
                              10,
                              Math.round((w.avgUnits / maxVal) * 140),
                            );
                            const isDemoOrPost = w.offset >= 0;
                            return (
                              <div
                                key={w.offset}
                                className="flex flex-col items-center gap-1.5"
                              >
                                {isDemoOrPost && w.liftPct != null ? (
                                  <span
                                    className="text-[11px] font-semibold px-1.5 py-0.5 rounded tab-num"
                                    style={{
                                      background:
                                        w.liftPct >= 0 ? okBg : "#f3f4ef",
                                      color: w.liftPct >= 0 ? okInk : muted,
                                    }}
                                  >
                                    {fmtPitchPct(w.liftPct, true)}
                                  </span>
                                ) : (
                                  <span className="text-[11px]" style={{ color: muted }}>
                                    Base
                                  </span>
                                )}
                                <span
                                  className="text-xs font-bold tab-num"
                                  style={{ color: ink }}
                                >
                                  {w.avgUnits}
                                </span>
                                <div
                                  className="w-full max-w-[68px] rounded-t-lg transition-all"
                                  style={{
                                    height: pct,
                                    background: isDemoOrPost
                                      ? accentHex
                                      : "#c8ccbe",
                                  }}
                                />
                                <span
                                  className="text-[11px] font-medium text-center leading-tight"
                                  style={{ color: ink }}
                                >
                                  {w.label}
                                </span>
                              </div>
                            );
                          });
                        })()}
                      </div>
                      {data.posHalo.note ? (
                        <p className="text-xs" style={{ color: muted }}>
                          {data.posHalo.note}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div
                      className="rounded-xl p-5 space-y-3"
                      style={{
                        border: `1px solid ${border}`,
                        background: "#fafaf6",
                      }}
                    >
                      <p className="text-xs font-medium" style={{ color: muted }}>
                        Top activated doors — units sold vs samples distributed
                      </p>
                      {(() => {
                        const top = (data.topStoreWins || []).slice(0, 6);
                        const maxU = Math.max(
                          1,
                          ...top.map((r) =>
                            Number(
                              r.adjustedRegisterUnits ?? r.repObservedUnits ?? 0,
                            ),
                          ),
                        );
                        return (
                          <div className="space-y-2.5">
                            {top.map((r, rIdx) => {
                              const units = Number(
                                r.adjustedRegisterUnits ??
                                  r.repObservedUnits ??
                                  0,
                              );
                              const widthPct = Math.max(
                                6,
                                Math.round((units / maxU) * 100),
                              );
                              return (
                                <div
                                  key={`${r.storeLabel}-${rIdx}`}
                                  className="space-y-1"
                                >
                                  <div className="flex items-center justify-between text-xs gap-2">
                                    <span
                                      className="font-semibold truncate"
                                      style={{ color: ink }}
                                    >
                                      {r.storeLabel || "Store"}
                                    </span>
                                    <span
                                      className="tab-num shrink-0"
                                      style={{ color: muted }}
                                    >
                                      <strong style={{ color: ink }}>
                                        {fmtPitchNum(units)}
                                      </strong>{" "}
                                      units · {fmtPitchNum(r.samplesDistributed)}{" "}
                                      samples
                                    </span>
                                  </div>
                                  <div
                                    className="h-2.5 w-full rounded-full overflow-hidden"
                                    style={{ background: "#e8eae1" }}
                                  >
                                    <div
                                      className="h-full rounded-full"
                                      style={{
                                        width: `${widthPct}%`,
                                        background: accentHex,
                                      }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                    <p className="text-xs" style={{ color: muted }}>
                      {data.posHalo?.note ||
                        "Connect retailer POS sales feeds to unlock 2–4 week post-demo register velocity halo alongside rep-observed velocity."}
                    </p>
                  </div>
                )
              ) : null}

              {slide.id === "shelf" && data.shelfCompliance ? (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[
                      {
                        label: "On-Shelf Availability (OSA)",
                        value: fmtPitchPct(data.shelfCompliance.osaRatePct),
                        pct: data.shelfCompliance.osaRatePct ?? 0,
                        detail: `${data.shelfCompliance.onShelfCount} of ${data.shelfCompliance.auditedVisits} audited visits confirmed on shelf`,
                        ok: (data.shelfCompliance.osaRatePct ?? 0) >= 85,
                      },
                      {
                        label: "Price Tag Compliance",
                        value: fmtPitchPct(data.shelfCompliance.priceTagRatePct),
                        pct: data.shelfCompliance.priceTagRatePct ?? 0,
                        detail: `${data.shelfCompliance.priceTagVisibleCount} of ${data.shelfCompliance.auditedVisits} audited visits with legible shelf price tag`,
                        ok: (data.shelfCompliance.priceTagRatePct ?? 0) >= 80,
                      },
                    ].map((meter) => (
                      <div
                        key={meter.label}
                        className="rounded-xl p-5 space-y-3"
                        style={{
                          border: `1px solid ${border}`,
                          background: "#fafaf6",
                        }}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <p
                            className="mono text-[10px] font-semibold uppercase tracking-wider"
                            style={{ color: muted }}
                          >
                            {meter.label}
                          </p>
                          <span
                            className="display text-3xl font-bold tab-num"
                            style={{ color: meter.ok ? okInk : warnInk }}
                          >
                            {meter.value}
                          </span>
                        </div>
                        <div
                          className="h-3 w-full rounded-full overflow-hidden"
                          style={{ background: "#e5e7dd" }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, Math.max(0, meter.pct))}%`,
                              background: meter.ok ? okInk : warnInk,
                            }}
                          />
                        </div>
                        <p className="text-xs" style={{ color: muted }}>
                          {meter.detail}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      {
                        label: "Audited visits",
                        value: fmtPitchNum(data.shelfCompliance.auditedVisits),
                      },
                      {
                        label: "Avg facings",
                        value:
                          data.shelfCompliance.avgFacings != null
                            ? String(data.shelfCompliance.avgFacings)
                            : "—",
                      },
                      {
                        label: "Median shelf price",
                        value: data.shelfCompliance.medianPrice
                          ? `$${data.shelfCompliance.medianPrice}`
                          : "—",
                      },
                      {
                        label: "OOS gaps flagged",
                        value: fmtPitchNum(data.shelfCompliance.oosGapsFlagged),
                      },
                    ].map((cell) => (
                      <div
                        key={cell.label}
                        className="rounded-xl p-4"
                        style={{
                          border: `1px solid ${border}`,
                          background: "#ffffff",
                        }}
                      >
                        <p
                          className="mono text-[10px] font-semibold uppercase tracking-wider"
                          style={{ color: muted }}
                        >
                          {cell.label}
                        </p>
                        <p
                          className="display text-2xl font-bold mt-1 tab-num"
                          style={{ color: ink }}
                        >
                          {cell.value}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {slide.id === "merchandising" && data.merchandisingLift?.available ? (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div
                      className="rounded-xl p-4"
                      style={{
                        border: `1px solid ${okBorder}`,
                        background: okBg,
                      }}
                    >
                      <p
                        className="mono text-[10px] font-semibold uppercase tracking-wider"
                        style={{ color: okInk }}
                      >
                        Cooler / Endcap vs. Main Aisle
                      </p>
                      <p
                        className="display text-2xl font-bold mt-1 tab-num"
                        style={{ color: okInk }}
                      >
                        {data.merchandisingLift.secondaryDisplayMultiplier != null
                          ? `${data.merchandisingLift.secondaryDisplayMultiplier.toFixed(2)}x`
                          : data.merchandisingLift.placements[0]?.avgUnitsPerDemo != null
                            ? `${data.merchandisingLift.placements[0].avgUnitsPerDemo} units/demo`
                            : "—"}
                      </p>
                      <p className="text-xs mt-1" style={{ color: okInk }}>
                        {data.merchandisingLift.aisleAvgUnits != null
                          ? `vs. ${data.merchandisingLift.aisleAvgUnits} avg units/demo on main aisle`
                          : `${fmtPitchNum(data.merchandisingLift.auditedVisits)} audited placement demos`}
                      </p>
                    </div>

                    <div
                      className="rounded-xl p-4"
                      style={{
                        border: `1px solid ${border}`,
                        background: "#ffffff",
                      }}
                    >
                      <p
                        className="mono text-[10px] font-semibold uppercase tracking-wider"
                        style={{ color: muted }}
                      >
                        Promo-Tag Velocity Lift
                      </p>
                      <p
                        className="display text-2xl font-bold mt-1 tab-num"
                        style={{ color: ink }}
                      >
                        {data.merchandisingLift.promoTag?.unitsMultiplier != null
                          ? `${data.merchandisingLift.promoTag.unitsMultiplier.toFixed(2)}x`
                          : data.merchandisingLift.promoTag?.conversionDeltaPts != null
                            ? `${data.merchandisingLift.promoTag.conversionDeltaPts > 0 ? "+" : ""}${data.merchandisingLift.promoTag.conversionDeltaPts} pp`
                            : "—"}
                      </p>
                      <p className="text-xs mt-1" style={{ color: muted }}>
                        {data.merchandisingLift.promoTag?.conversionDeltaPts != null
                          ? `${data.merchandisingLift.promoTag.conversionDeltaPts > 0 ? "+" : ""}${data.merchandisingLift.promoTag.conversionDeltaPts} pp conversion with visible promo tag`
                          : "Promo shelf tag vs. standard everyday shelf tag"}
                      </p>
                    </div>

                    <div
                      className="rounded-xl p-4"
                      style={{
                        border: `1px solid ${border}`,
                        background: "#ffffff",
                      }}
                    >
                      <p
                        className="mono text-[10px] font-semibold uppercase tracking-wider"
                        style={{ color: muted }}
                      >
                        Optimal Price &amp; Shelf Facings
                      </p>
                      <p
                        className="display text-2xl font-bold mt-1 tab-num"
                        style={{ color: ink }}
                      >
                        {data.merchandisingLift.priceElasticity?.optimalTierLabel ||
                          (data.merchandisingLift.beforeAfterPairs[0]?.latestFacings != null
                            ? `${data.merchandisingLift.beforeAfterPairs[0].latestFacings} facings`
                            : "Verified")}
                      </p>
                      <p className="text-xs mt-1" style={{ color: muted }}>
                        {data.merchandisingLift.priceElasticity?.promoVsPremiumMultiplier != null
                          ? `${data.merchandisingLift.priceElasticity.promoVsPremiumMultiplier.toFixed(2)}x volume vs. premium price tier`
                          : `${data.merchandisingLift.beforeAfterPairs.length} repeat-visit shelf progressions`}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    {data.merchandisingLift.placements.length > 0 ? (
                      <div
                        className={
                          data.merchandisingLift.beforeAfterPairs.some(
                            (p) => p.beforePhotoUrl && p.afterPhotoUrl,
                          )
                            ? "lg:col-span-6 space-y-3"
                            : "lg:col-span-12 space-y-3"
                        }
                      >
                        <h3
                          className="text-sm font-semibold m-0"
                          style={{ color: ink }}
                        >
                          Velocity by In-Store Placement
                        </h3>
                        <div
                          className="overflow-x-auto rounded-xl"
                          style={{ border: `1px solid ${border}` }}
                        >
                          <table className="w-full text-xs sm:text-sm border-collapse">
                            <thead>
                              <tr
                                className="text-left text-[11px] uppercase tracking-wider"
                                style={{
                                  background: "#f8f8f4",
                                  color: muted,
                                  borderBottom: `1px solid ${border}`,
                                }}
                              >
                                <th className="py-2.5 px-3 font-semibold">Placement</th>
                                <th className="py-2.5 px-3 font-semibold text-right">Demos</th>
                                <th className="py-2.5 px-3 font-semibold text-right">Units / Demo</th>
                                <th className="py-2.5 px-3 font-semibold text-right">Conv %</th>
                                <th className="py-2.5 px-3 font-semibold text-right">Lift vs. Aisle</th>
                              </tr>
                            </thead>
                            <tbody>
                              {data.merchandisingLift.placements.map((pl) => (
                                <tr
                                  key={pl.level || pl.label}
                                  style={{ borderBottom: `1px solid ${border}` }}
                                >
                                  <td className="py-2.5 px-3 font-semibold" style={{ color: ink }}>
                                    {pl.label}
                                  </td>
                                  <td className="py-2.5 px-3 text-right tab-num" style={{ color: ink }}>
                                    {fmtPitchNum(pl.visits)}
                                  </td>
                                  <td className="py-2.5 px-3 text-right tab-num font-semibold" style={{ color: ink }}>
                                    {pl.avgUnitsPerDemo != null ? pl.avgUnitsPerDemo : "—"}
                                  </td>
                                  <td className="py-2.5 px-3 text-right tab-num" style={{ color: ink }}>
                                    {fmtPitchPct(pl.conversionPct)}
                                  </td>
                                  <td
                                    className="py-2.5 px-3 text-right tab-num font-semibold"
                                    style={{
                                      color:
                                        (pl.liftVsAislePct ?? 0) > 0 ? okInk : muted,
                                    }}
                                  >
                                    {pl.liftVsAislePct != null
                                      ? fmtPitchPct(pl.liftVsAislePct, true)
                                      : "Baseline"}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : null}

                    {(() => {
                      const photoPairs = data.merchandisingLift.beforeAfterPairs.filter(
                        (p) => p.beforePhotoUrl && p.afterPhotoUrl,
                      );
                      if (photoPairs.length === 0) return null;
                      const safeIdx = Math.min(merchPairIdx, photoPairs.length - 1);
                      const pair = photoPairs[safeIdx];
                      return (
                        <div
                          className={
                            data.merchandisingLift.placements.length > 0
                              ? "lg:col-span-6 space-y-2.5"
                              : "lg:col-span-12 space-y-2.5"
                          }
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3
                              className="text-sm font-semibold m-0"
                              style={{ color: ink }}
                            >
                              Repeat-Visit Shelf Progression · {pair.storeName}
                            </h3>
                            {photoPairs.length > 1 ? (
                              <div className="flex flex-wrap gap-1">
                                {photoPairs.map((cand, cIdx) => (
                                  <button
                                    key={`${cand.storeName}-${cIdx}`}
                                    type="button"
                                    onClick={() => setMerchPairIdx(cIdx)}
                                    className="px-2 py-0.5 rounded-full text-[11px] font-medium cursor-pointer"
                                    style={
                                      cIdx === safeIdx
                                        ? {
                                            background: ink,
                                            color: "#ffffff",
                                          }
                                        : {
                                            background: "#f4f5ef",
                                            color: muted,
                                            border: `1px solid ${border}`,
                                          }
                                    }
                                  >
                                    {cand.storeName}
                                  </button>
                                ))}
                              </div>
                            ) : null}
                          </div>
                          <BeforeAfterPhotoSlider
                            beforeUrl={pair.beforePhotoUrl!}
                            afterUrl={pair.afterPhotoUrl!}
                            beforeDate={pair.beforePhotoDate || pair.firstDate}
                            afterDate={pair.afterPhotoDate || pair.latestDate}
                            storeName={pair.storeName}
                            firstFacings={pair.firstFacings}
                            latestFacings={pair.latestFacings}
                            facingsDelta={pair.facingsDelta}
                            visitCount={pair.visitCount}
                            lightTheme
                          />
                        </div>
                      );
                    })()}
                  </div>
                </div>
              ) : null}

              {slide.id === "shelf-concept" && data.brand?.shelfConceptImageUrl ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold"
                      style={{
                        background: "#f4f5ef",
                        color: ink,
                        border: `1px solid ${border}`,
                      }}
                    >
                      {data.brand.shelfConceptFormat || "16:9 Retailer Lookbook Plate"}
                    </span>
                    <span className="mono text-[11px]" style={{ color: muted }}>
                      Proposed retail placement
                    </span>
                  </div>
                  <div
                    data-testid="public-pitch-shelf-concept-plate"
                    className="aspect-[16/9] w-full rounded-xl overflow-hidden editorial-photo-frame"
                    style={{
                      background: "#14160f",
                      border: `1px solid ${border}`,
                      boxShadow: "0 10px 28px -18px rgba(20, 22, 15, 0.28)",
                    }}
                  >
                    <img
                      src={data.brand.shelfConceptImageUrl}
                      alt={`${brandDisplayName || "Brand"} proposed shelf and cold-box placement`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  {data.brand.shelfConceptNote ? (
                    <div
                      className="rounded-xl p-4"
                      style={{
                        background: "#fafaf6",
                        border: `1px solid ${border}`,
                      }}
                    >
                      <p
                        className="text-xs font-semibold uppercase tracking-wider mb-1"
                        style={{ color: muted }}
                      >
                        Merchandising &amp; Fixture Spec
                      </p>
                      <p className="text-sm leading-relaxed" style={{ color: ink }}>
                        {data.brand.shelfConceptNote}
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {slide.id === "stores" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(data.topStoreWins || []).map((row, i) => (
                    <div
                      key={`${row.storeLabel}-${i}`}
                      className="rounded-xl p-4 space-y-1.5"
                      style={{
                        border: `1px solid ${border}`,
                        background: "#fafaf6",
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-sm" style={{ color: ink }}>
                          {String(row.storeLabel || "Store")}
                        </p>
                        <span
                          className="text-[11px] font-medium px-2 py-0.5 rounded-md shrink-0 tab-num"
                          style={{
                            background: "#ffffff",
                            color: muted,
                            border: `1px solid ${border}`,
                          }}
                        >
                          {fmtPitchNum(row.visits)}{" "}
                          {Number(row.visits) === 1 ? "visit" : "visits"}
                        </span>
                      </div>
                      {[row.retailerBanner, row.market].filter(Boolean).length >
                      0 ? (
                        <p className="text-xs" style={{ color: muted }}>
                          {[row.retailerBanner, row.market]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      ) : null}
                      <p
                        className="text-xs pt-0.5 tab-num font-medium"
                        style={{ color: ink }}
                      >
                        {fmtPitchNum(row.samplesDistributed)} samples ·{" "}
                        {fmtPitchNum(row.repObservedUnits)} rep units
                        {row.adjustedRegisterUnits != null
                          ? ` · ${fmtPitchNum(row.adjustedRegisterUnits)} register`
                          : ""}
                      </p>
                      {row.highlight ? (
                        <p
                          className="text-xs pt-1 leading-snug"
                          style={{ color: muted }}
                        >
                          {String(row.highlight)}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}

              {slide.id === "skus" && winningSkus.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr
                        className="text-left text-xs uppercase tracking-wider"
                        style={{
                          color: muted,
                          borderBottom: `1px solid ${border}`,
                        }}
                      >
                        <th className="py-2 pr-3 font-semibold">SKU</th>
                        <th className="py-2 px-3 font-semibold text-right">Demos</th>
                        <th className="py-2 px-3 font-semibold text-right">Sampled</th>
                        <th className="py-2 px-3 font-semibold text-right">Units sold</th>
                        <th className="py-2 px-3 font-semibold text-right">Units / demo</th>
                        <th className="py-2 px-3 font-semibold text-right">Conversion</th>
                        <th className="py-2 pl-3 font-semibold text-right">Share</th>
                      </tr>
                    </thead>
                    <tbody>
                      {winningSkus.map((sku, sIdx) => (
                        <tr
                          key={`${sku.skuName}-${sIdx}`}
                          style={{ borderBottom: `1px solid ${border}` }}
                        >
                          <td className="py-2.5 pr-3">
                            <p className="font-semibold" style={{ color: ink }}>
                              {sku.skuName}
                            </p>
                            {sku.category ? (
                              <p className="text-xs" style={{ color: muted }}>
                                {sku.category}
                              </p>
                            ) : null}
                          </td>
                          <td className="py-2.5 px-3 text-right tab-num" style={{ color: ink }}>
                            {fmtPitchNum(sku.demosCount)}
                          </td>
                          <td className="py-2.5 px-3 text-right tab-num" style={{ color: ink }}>
                            {fmtPitchNum(sku.samplesCount)}
                          </td>
                          <td className="py-2.5 px-3 text-right tab-num font-semibold" style={{ color: ink }}>
                            {fmtPitchNum(sku.unitsSold)}
                          </td>
                          <td className="py-2.5 px-3 text-right tab-num font-semibold" style={{ color: okInk }}>
                            {sku.unitsPerDemo != null ? sku.unitsPerDemo : "—"}
                          </td>
                          <td className="py-2.5 px-3 text-right tab-num" style={{ color: ink }}>
                            {fmtPitchPct(sku.conversionPct)}
                          </td>
                          <td className="py-2.5 pl-3 text-right tab-num" style={{ color: muted }}>
                            {fmtPitchPct(sku.sharePct)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {slide.id === "voice" && data.shopperVoice ? (
                <div className="space-y-4">
                  {data.shopperVoice.themes.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {data.shopperVoice.themes.map((t, tIdx) => (
                        <span
                          key={`${t.label}-${tIdx}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium"
                          style={{
                            background: t.section === "liked" ? okBg : "#f4f5ef",
                            color: t.section === "liked" ? okInk : ink,
                            border: `1px solid ${
                              t.section === "liked" ? okBorder : border
                            }`,
                          }}
                        >
                          <span>{t.label}</span>
                          {t.recapCount > 0 ? (
                            <span className="tab-num opacity-75">
                              · {t.recapCount}
                            </span>
                          ) : null}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(data.shopperVoice.quotes.length > 0
                      ? data.shopperVoice.quotes
                      : data.shopperVoice.themes
                          .filter((t) => t.quote)
                          .map((t) => ({
                            section: t.section,
                            label: t.label,
                            quote: t.quote || "",
                          }))
                    )
                      .slice(0, 6)
                      .map((q, qIdx) => (
                        <blockquote
                          key={`${q.label}-${qIdx}`}
                          className="rounded-xl p-4 space-y-2 m-0"
                          style={{
                            border: `1px solid ${border}`,
                            background: "#fafaf6",
                          }}
                        >
                          <p
                            className="mono text-[10px] font-semibold uppercase tracking-wider"
                            style={{
                              color: q.section === "liked" ? okInk : muted,
                            }}
                          >
                            {q.label || sectionLabel(q.section)}
                          </p>
                          <p
                            className="editorial-serif italic text-[15px] leading-relaxed"
                            style={{ color: ink }}
                          >
                            “{q.quote}”
                          </p>
                        </blockquote>
                      ))}
                  </div>
                  <p className="text-xs tab-num" style={{ color: muted }}>
                    Synthesized from {fmtPitchNum(data.shopperVoice.commentCount)}{" "}
                    verified shopper comments across{" "}
                    {fmtPitchNum(data.shopperVoice.recapCount)} approved recaps.
                  </p>
                </div>
              ) : null}

              {slide.id.startsWith("photos-") && "photos" in slide ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {slide.photos.map((p) => {
                    const globalIdx = photos.findIndex(
                      (all) =>
                        (p.id && all.id === p.id) || all.url === p.url,
                    );
                    return (
                      <button
                        key={p.id || p.url}
                        type="button"
                        className="rounded-xl overflow-hidden text-left transition hover:opacity-95 cursor-pointer"
                        style={{
                          border: `1px solid ${border}`,
                          background: "#ffffff",
                        }}
                        onClick={() =>
                          setLightboxIndex(globalIdx >= 0 ? globalIdx : 0)
                        }
                      >
                        <img
                          src={p.url}
                          alt={p.caption || p.store || "Demo photo"}
                          className="w-full aspect-[4/3] object-cover"
                          loading="lazy"
                        />
                        <div className="p-2.5 space-y-0.5">
                          <p
                            className="text-xs font-semibold"
                            style={{ color: ink }}
                          >
                            {p.store || p.retailer || "Store"}
                          </p>
                          {p.caption ? (
                            <p
                              className="text-[11px] leading-snug"
                              style={{ color: ink }}
                            >
                              {p.caption}
                            </p>
                          ) : null}
                          <p
                            className="text-[11px] tab-num"
                            style={{ color: muted }}
                          >
                            {[p.market, p.eventDate].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </>
          )}
        </div>
      </section>
    );
  };

  return (
    <RecapDocument
      page
      brandName={brandDisplayName}
      actions={
        <div className="no-print print:hidden flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={exportingPptx}
            onClick={() => void handleDownloadPptx()}
            className="group inline-flex items-center gap-2 pl-3.5 pr-1.5 py-1 rounded-full text-xs font-semibold transition-[transform,opacity] duration-200 hover:opacity-95 active:scale-[0.98] disabled:opacity-60 cursor-pointer whitespace-nowrap"
            style={{
              background: "#14160f",
              color: "#ffffff",
              border: "1px solid #14160f",
              transitionTimingFunction: "cubic-bezier(0.32, 0.72, 0, 1)",
            }}
          >
            <span>{exportingPptx ? "Building .pptx…" : "Download .pptx"}</span>
            <span
              className="inline-flex items-center justify-center w-6 h-6 rounded-full transition-transform duration-200 group-hover:translate-y-0.5"
              style={{ background: "rgba(255, 255, 255, 0.14)" }}
              aria-hidden
            >
              <Download size={12} strokeWidth={1.6} />
            </span>
          </button>
          <div ref={moreContainerRef} className="relative">
            <button
              type="button"
              aria-label="More options"
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-85 cursor-pointer"
              style={{
                border: `1px solid ${border}`,
                background: "#ffffff",
                color: ink,
              }}
            >
              <MoreHorizontal size={14} strokeWidth={1.9} />
              <span className="hidden sm:inline">More</span>
            </button>
            {moreOpen ? (
              <div
                role="menu"
                aria-label="Deck actions"
                className="absolute right-0 mt-1.5 w-48 rounded-xl p-1.5 z-30 space-y-0.5"
                style={{
                  background: "#ffffff",
                  border: `1px solid ${border}`,
                  boxShadow: "0 12px 28px rgba(20, 22, 15, 0.1)",
                }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleCopyLink()}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-[#f6f6f2] cursor-pointer"
                  style={{ color: ink }}
                >
                  <span className="inline-flex items-center gap-2">
                    {copiedLink ? (
                      <Check size={13} strokeWidth={2} style={{ color: okInk }} />
                    ) : (
                      <Copy size={13} strokeWidth={1.85} />
                    )}
                    {copiedLink ? "Copied" : "Copy link"}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    const csv = buildPitchStoreCsv(data);
                    downloadCsvFile(
                      sanitizeCsvFilename(data.title || brandDisplayName || undefined, "store-data"),
                      csv,
                    );
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-[#f6f6f2] cursor-pointer"
                  style={{ color: ink }}
                >
                  <FileSpreadsheet size={13} strokeWidth={1.85} />
                  Download CSV
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    window.print();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-[#f6f6f2] cursor-pointer"
                  style={{ color: ink }}
                >
                  <FileDown size={13} strokeWidth={1.85} />
                  Save PDF
                </button>
                <div
                  role="separator"
                  className="my-1"
                  style={{ borderTop: `1px solid ${border}` }}
                />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setViewMode("readout");
                    setMoreOpen(false);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-[#f6f6f2] cursor-pointer"
                  style={{ color: ink }}
                >
                  <span className="inline-flex items-center gap-2">
                    <FileText size={13} strokeWidth={1.85} />
                    Readout
                  </span>
                  {viewMode === "readout" ? (
                    <Check size={13} strokeWidth={2} style={{ color: okInk }} />
                  ) : null}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setViewMode("deck");
                    setMoreOpen(false);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-[#f6f6f2] cursor-pointer"
                  style={{ color: ink }}
                >
                  <span className="inline-flex items-center gap-2">
                    <Presentation size={13} strokeWidth={1.85} />
                    Deck
                  </span>
                  {viewMode === "deck" ? (
                    <Check size={13} strokeWidth={2} style={{ color: okInk }} />
                  ) : null}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setViewMode("scroll");
                    setMoreOpen(false);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-[#f6f6f2] cursor-pointer"
                  style={{ color: ink }}
                >
                  <span className="inline-flex items-center gap-2">
                    <LayoutGrid size={13} strokeWidth={1.85} />
                    All slides
                  </span>
                  {viewMode === "scroll" ? (
                    <Check size={13} strokeWidth={2} style={{ color: okInk }} />
                  ) : null}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      }
    >
      <main className="recap-doc-body space-y-5">
        {pptxNotice ? (
          <div
            role="status"
            className="no-print print:hidden rounded-lg px-3.5 py-2 text-xs font-medium"
            style={{
              background: okBg,
              color: okInk,
              border: `1px solid ${okBorder}`,
            }}
          >
            {pptxNotice}
          </div>
        ) : null}

        {viewMode === "readout" ? (
          <div
            className="rounded-[1.5rem] p-1.5 print:p-0 print:bg-transparent print:border-0"
            style={{
              background: "rgba(20, 22, 15, 0.035)",
              border: "1px solid rgba(20, 22, 15, 0.07)",
            }}
          >
          <article
            aria-label="Retail Buyer Proof Readout"
            className="rounded-[1.125rem] overflow-hidden print:rounded-none print:shadow-none"
            style={{
              background: "#ffffff",
              border: `1px solid ${border}`,
              boxShadow:
                "inset 0 1px 0 rgba(255,255,255,0.85), 0 10px 28px -18px rgba(20,22,15,0.14)",
            }}
          >
            <div className="h-1.5 w-full" style={{ background: accentHex }} />
            {data.brand?.pitchCoverImageUrl ? (
              <div
                data-testid="public-pitch-hero-cover"
                className="relative w-full aspect-[16/9] max-h-[340px] print:max-h-56 overflow-hidden editorial-photo-frame"
                style={{
                  background: "#14160f",
                  borderBottom: `1px solid ${border}`,
                }}
              >
                <img
                  src={data.brand.pitchCoverImageUrl}
                  alt={`${brandDisplayName || "Brand"} buyer proof pack editorial hero`}
                  className="w-full h-full object-cover"
                />
              </div>
            ) : null}
            <div className="p-6 sm:p-8 space-y-7">
              {/* Executive Masthead */}
              <header
                className="pb-5 space-y-2"
                style={{ borderBottom: `1px solid ${border}` }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p
                    className="text-xs font-semibold uppercase tracking-wider"
                    style={{ color: muted }}
                  >
                    {[
                      brandDisplayName || "Brand",
                      data.retailerFilter
                        ? `${data.retailerFilter} Buyer Readout`
                        : "Retail Buyer Proof Pack",
                      data.buyerName ? `Prepared for ${data.buyerName}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {periodLabel ? (
                    <span
                      className="text-xs font-medium px-2.5 py-1 rounded-md tab-num"
                      style={{
                        background: "#f4f5ef",
                        color: ink,
                        border: `1px solid ${border}`,
                      }}
                    >
                      {periodLabel}
                      {data.marketFilter ? ` · ${data.marketFilter}` : ""}
                    </span>
                  ) : null}
                </div>
                <h1
                  className="editorial-serif text-2xl sm:text-4xl font-medium"
                  style={{ color: ink, letterSpacing: "-0.02em", lineHeight: 1.1 }}
                >
                  {data.title || "Retail Buyer Proof Pack"}
                </h1>
                {data.subtitle ? (
                  <p className="text-sm sm:text-base" style={{ color: muted }}>
                    {data.subtitle}
                  </p>
                ) : null}
                {sellStory ? (
                  <p
                    className="text-sm sm:text-[15px] leading-relaxed pt-1"
                    style={{ color: ink }}
                  >
                    {sellStory}
                  </p>
                ) : null}
              </header>

              {/* Verified Velocity & Conversion Strip */}
              <section aria-label="Verified velocity metrics">
                <RecapKpiStrip items={kpiItems} />
              </section>

              {/* Executive Proof Summary: US Footprint, 2–4 Week POS Halo & Shelf Audit / OSA */}
              {((data.footprint && (data.footprint.states?.length ?? 0) > 0) ||
                (data.posHalo?.available && data.posHalo.weeks.length > 0) ||
                (data.shelfCompliance?.available && data.shelfCompliance.auditedVisits > 0)) ? (
                <div className="space-y-4">
                  {data.footprint && (data.footprint.states?.length ?? 0) > 0 ? (
                    <section
                      aria-label="US activation footprint summary"
                      className="rounded-xl p-4 sm:p-5 space-y-3 break-inside-avoid"
                      style={{
                        background: "#fafaf6",
                        border: `1px solid ${border}`,
                      }}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h2
                          className="display text-base sm:text-lg font-semibold m-0"
                          style={{ color: ink, letterSpacing: "-0.02em" }}
                        >
                          US Footprint
                        </h2>
                        <span className="text-xs tab-num" style={{ color: muted }}>
                          {data.footprint.statesCount}{" "}
                          {data.footprint.statesCount === 1 ? "state" : "states"} ·{" "}
                          {data.footprint.marketsCount}{" "}
                          {data.footprint.marketsCount === 1 ? "market" : "markets"}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                        <div
                          className="lg:col-span-6 rounded-lg p-2.5"
                          style={{ background: "#ffffff", border: `1px solid ${border}` }}
                        >
                          <PitchFootprintMap
                            states={data.footprint.states || []}
                            accentHex={accentHex}
                          />
                        </div>
                        <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {(data.footprint.states || []).slice(0, 6).map((st) => (
                            <div
                              key={st.state}
                              className="rounded-lg px-3 py-2"
                              style={{ background: "#ffffff", border: `1px solid ${border}` }}
                            >
                              <div className="flex items-baseline justify-between gap-1">
                                <span className="text-xs font-bold" style={{ color: ink }}>
                                  {st.state}
                                </span>
                                <span className="text-[11px] tab-num" style={{ color: muted }}>
                                  {fmtPitchNum(st.stores)} {st.stores === 1 ? "door" : "doors"}
                                </span>
                              </div>
                              <p className="text-[11px] tab-num m-0 mt-0.5" style={{ color: muted }}>
                                {fmtPitchNum(st.visits)} demos · {fmtPitchNum(st.registerUnits ?? st.repUnits)} u
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </section>
                  ) : null}

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                    {data.posHalo?.available && data.posHalo.weeks.length > 0 ? (
                      <section
                        aria-label="2 to 4 week POS halo summary"
                        className={`rounded-xl p-4 sm:p-5 space-y-3 break-inside-avoid ${
                          !(data.shelfCompliance?.available && data.shelfCompliance.auditedVisits > 0)
                            ? "lg:col-span-2"
                            : ""
                        }`}
                        style={{
                          background: "#fafaf6",
                          border: `1px solid ${border}`,
                        }}
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h2
                            className="display text-base sm:text-lg font-semibold m-0"
                            style={{ color: ink, letterSpacing: "-0.02em" }}
                          >
                            2–4 Week POS Halo
                          </h2>
                          <span className="text-xs tab-num" style={{ color: muted }}>
                            {fmtPitchNum(data.posHalo.matchedStores)} matched POS doors
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {[
                            {
                              label: "Baseline",
                              value:
                                data.posHalo.baselineAvgUnits != null
                                  ? `${data.posHalo.baselineAvgUnits} u/wk`
                                  : "—",
                              accent: false,
                            },
                            {
                              label: "Demo wk",
                              value: fmtPitchPct(data.posHalo.demoWeekLiftPct, true),
                              accent: true,
                            },
                            {
                              label: "Wk +1–+4",
                              value: fmtPitchPct(data.posHalo.postDemoHaloPct, true),
                              accent: true,
                            },
                          ].map((cell) => (
                            <div
                              key={cell.label}
                              className="rounded-lg p-2.5"
                              style={{
                                background: cell.accent ? okBg : "#ffffff",
                                border: `1px solid ${cell.accent ? okBorder : border}`,
                              }}
                            >
                              <p
                                className="mono text-[10px] font-semibold uppercase tracking-wider m-0"
                                style={{ color: cell.accent ? okInk : muted }}
                              >
                                {cell.label}
                              </p>
                              <p
                                className="display text-lg font-bold mt-0.5 m-0 tab-num"
                                style={{ color: cell.accent ? okInk : ink }}
                              >
                                {cell.value}
                              </p>
                            </div>
                          ))}
                        </div>
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-[11px] tab-num">
                          {data.posHalo.weeks.slice(0, 6).map((w) => (
                            <div
                              key={w.offset}
                              className="rounded-md px-2 py-1.5 text-center"
                              style={{ background: "#ffffff", border: `1px solid ${border}` }}
                            >
                              <div className="truncate" style={{ color: muted }}>{w.label}</div>
                              <div className="font-bold mt-0.5" style={{ color: ink }}>{w.avgUnits} u</div>
                              {w.offset >= 0 && w.liftPct != null ? (
                                <div style={{ color: w.liftPct >= 0 ? okInk : warnInk }}>
                                  {fmtPitchPct(w.liftPct, true)}
                                </div>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      </section>
                    ) : null}

                    {data.shelfCompliance?.available && data.shelfCompliance.auditedVisits > 0 ? (
                      <section
                        aria-label="Shelf audit and OSA summary"
                        className={`rounded-xl p-4 sm:p-5 space-y-3 break-inside-avoid ${
                          !(data.posHalo?.available && data.posHalo.weeks.length > 0)
                            ? "lg:col-span-2"
                            : ""
                        }`}
                        style={{
                          background: "#fafaf6",
                          border: `1px solid ${border}`,
                        }}
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h2
                            className="display text-base sm:text-lg font-semibold m-0"
                            style={{ color: ink, letterSpacing: "-0.02em" }}
                          >
                            Shelf Audit &amp; OSA
                          </h2>
                          <span className="text-xs tab-num" style={{ color: muted }}>
                            {fmtPitchNum(data.shelfCompliance.auditedVisits)} audited visits
                          </span>
                        </div>
                        <div className="space-y-2.5">
                          {[
                            {
                              label: "On-Shelf Availability (OSA)",
                              value: fmtPitchPct(data.shelfCompliance.osaRatePct),
                              pct: data.shelfCompliance.osaRatePct ?? 0,
                              ok: (data.shelfCompliance.osaRatePct ?? 0) >= 85,
                            },
                            {
                              label: "Price Tag Compliance",
                              value: fmtPitchPct(data.shelfCompliance.priceTagRatePct),
                              pct: data.shelfCompliance.priceTagRatePct ?? 0,
                              ok: (data.shelfCompliance.priceTagRatePct ?? 0) >= 80,
                            },
                          ].map((m) => (
                            <div key={m.label} className="space-y-1">
                              <div className="flex items-baseline justify-between gap-2 text-xs">
                                <span className="font-medium" style={{ color: ink }}>{m.label}</span>
                                <span
                                  className="font-bold tab-num"
                                  style={{ color: m.ok ? okInk : warnInk }}
                                >
                                  {m.value}
                                </span>
                              </div>
                              <div
                                className="h-2 rounded-full overflow-hidden"
                                style={{ background: "#e5e7dd" }}
                              >
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.min(100, Math.max(0, m.pct))}%`,
                                    background: m.ok ? okInk : warnInk,
                                  }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="grid grid-cols-3 gap-2 pt-1 text-xs tab-num">
                          <div
                            className="rounded-lg px-2.5 py-2"
                            style={{ background: "#ffffff", border: `1px solid ${border}` }}
                          >
                            <div className="text-[10px] uppercase" style={{ color: muted }}>Facings</div>
                            <div className="font-bold mt-0.5" style={{ color: ink }}>
                              {data.shelfCompliance.avgFacings != null
                                ? String(data.shelfCompliance.avgFacings)
                                : "—"}
                            </div>
                          </div>
                          <div
                            className="rounded-lg px-2.5 py-2"
                            style={{ background: "#ffffff", border: `1px solid ${border}` }}
                          >
                            <div className="text-[10px] uppercase" style={{ color: muted }}>Median price</div>
                            <div className="font-bold mt-0.5" style={{ color: ink }}>
                              {data.shelfCompliance.medianPrice
                                ? `$${data.shelfCompliance.medianPrice}`
                                : "—"}
                            </div>
                          </div>
                          <div
                            className="rounded-lg px-2.5 py-2"
                            style={{ background: "#ffffff", border: `1px solid ${border}` }}
                          >
                            <div className="text-[10px] uppercase" style={{ color: muted }}>OOS gaps</div>
                            <div className="font-bold mt-0.5" style={{ color: ink }}>
                              {fmtPitchNum(data.shelfCompliance.oosGapsFlagged)}
                            </div>
                          </div>
                        </div>
                      </section>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {/* Merchandising & Promo Lift Readout Strip */}
              {data.merchandisingLift?.available ? (
                <section
                  aria-label="Merchandising and promo lift"
                  className="space-y-3 break-inside-avoid"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h2
                      className="display text-lg font-semibold"
                      style={{ color: ink, letterSpacing: "-0.02em" }}
                    >
                      Merchandising &amp; Promo Lift
                    </h2>
                    <span className="text-xs tab-num" style={{ color: muted }}>
                      Observed velocity lift from secondary displays &amp; promo tags
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {data.merchandisingLift.secondaryDisplayMultiplier != null ? (
                      <div
                        className="rounded-lg p-3.5"
                        style={{ background: okBg, border: `1px solid ${okBorder}` }}
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-wider m-0" style={{ color: okInk }}>
                          Cooler / Endcap Multiplier
                        </p>
                        <p className="text-xl font-bold tab-num m-0 mt-1" style={{ color: okInk }}>
                          {data.merchandisingLift.secondaryDisplayMultiplier.toFixed(2)}x velocity
                        </p>
                      </div>
                    ) : null}
                    {data.merchandisingLift.promoTag?.unitsMultiplier != null ? (
                      <div
                        className="rounded-lg p-3.5"
                        style={{ background: "#fafaf6", border: `1px solid ${border}` }}
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-wider m-0" style={{ color: muted }}>
                          Promo-Tag Lift
                        </p>
                        <p className="text-xl font-bold tab-num m-0 mt-1" style={{ color: ink }}>
                          {data.merchandisingLift.promoTag.unitsMultiplier.toFixed(2)}x units/demo
                        </p>
                      </div>
                    ) : null}
                    {data.merchandisingLift.priceElasticity?.optimalTierLabel ? (
                      <div
                        className="rounded-lg p-3.5"
                        style={{ background: "#fafaf6", border: `1px solid ${border}` }}
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-wider m-0" style={{ color: muted }}>
                          Top Converting Price Tier
                        </p>
                        <p className="text-xl font-bold tab-num m-0 mt-1" style={{ color: ink }}>
                          {data.merchandisingLift.priceElasticity.optimalTierLabel}
                        </p>
                      </div>
                    ) : null}
                  </div>
                </section>
              ) : null}

              {/* Winning SKUs from SKU Scorecard */}
              {winningSkus.length > 0 ? (
                <section
                  aria-label="Winning SKUs"
                  className="space-y-3 break-inside-avoid"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h2
                      className="display text-lg font-semibold"
                      style={{ color: ink, letterSpacing: "-0.02em" }}
                    >
                      Winning SKUs
                    </h2>
                    <span className="text-xs tab-num" style={{ color: muted }}>
                      Verified in-store velocity &amp; sample-to-purchase conversion
                    </span>
                  </div>
                  <div className="overflow-x-auto rounded-lg" style={{ border: `1px solid ${border}` }}>
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr
                          className="text-left text-[11px] uppercase tracking-wider"
                          style={{
                            background: "#f8f8f4",
                            color: muted,
                            borderBottom: `1px solid ${border}`,
                          }}
                        >
                          <th className="py-2.5 px-3 font-semibold">Product / SKU</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Demos</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Sampled</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Units sold</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Units / demo</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Conversion</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Share</th>
                        </tr>
                      </thead>
                      <tbody>
                        {winningSkus.slice(0, 6).map((sku, idx) => (
                          <tr
                            key={`${sku.skuName}-${idx}`}
                            style={{ borderBottom: `1px solid ${border}` }}
                          >
                            <td className="py-2.5 px-3">
                              <p className="font-semibold" style={{ color: ink }}>
                                {sku.skuName}
                              </p>
                              {sku.category ? (
                                <p className="text-xs" style={{ color: muted }}>
                                  {sku.category}
                                </p>
                              ) : null}
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num" style={{ color: ink }}>
                              {fmtPitchNum(sku.demosCount)}
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num" style={{ color: ink }}>
                              {fmtPitchNum(sku.samplesCount)}
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num font-semibold" style={{ color: ink }}>
                              {fmtPitchNum(sku.unitsSold)}
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num font-semibold" style={{ color: okInk }}>
                              {sku.unitsPerDemo != null ? sku.unitsPerDemo : "—"}
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num" style={{ color: ink }}>
                              {fmtPitchPct(sku.conversionPct)}
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num" style={{ color: muted }}>
                              {fmtPitchPct(sku.sharePct)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ) : null}

              {/* Two-column Buyer Proof: Top Doors + Verbatim Shopper Quotes */}
              {((data.topStoreWins && data.topStoreWins.length > 0) ||
                (data.shopperVoice?.available &&
                  ((data.shopperVoice.quotes && data.shopperVoice.quotes.length > 0) ||
                    (data.shopperVoice.themes && data.shopperVoice.themes.length > 0)))) ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                  {data.topStoreWins && data.topStoreWins.length > 0 ? (
                    <section className="space-y-3 break-inside-avoid">
                      <h2
                        className="display text-lg font-semibold"
                        style={{ color: ink, letterSpacing: "-0.02em" }}
                      >
                        Top performing doors
                      </h2>
                      <div className="space-y-2">
                        {data.topStoreWins.slice(0, 5).map((row, idx) => (
                          <div
                            key={`${row.storeLabel}-${idx}`}
                            className="rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3"
                            style={{
                              background: "#fafaf6",
                              border: `1px solid ${border}`,
                            }}
                          >
                            <div className="min-w-0">
                              <p
                                className="text-sm font-semibold truncate"
                                style={{ color: ink }}
                              >
                                {row.storeLabel || "Store"}
                              </p>
                              <p className="text-xs truncate" style={{ color: muted }}>
                                {[
                                  row.market,
                                  `${fmtPitchNum(row.visits)} ${
                                    Number(row.visits) === 1 ? "demo" : "demos"
                                  }`,
                                  `${fmtPitchNum(row.samplesDistributed)} sampled`,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            </div>
                            <div className="text-right shrink-0 tab-num">
                              <p className="text-sm font-bold" style={{ color: ink }}>
                                {fmtPitchNum(
                                  row.adjustedRegisterUnits ?? row.repObservedUnits,
                                )}{" "}
                                units
                              </p>
                              {row.highlight ? (
                                <p className="text-[11px]" style={{ color: okInk }}>
                                  {row.highlight}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  ) : null}

                  {data.shopperVoice?.available ? (
                    <section className="space-y-3 break-inside-avoid">
                      <h2
                        className="display text-lg font-semibold"
                        style={{ color: ink, letterSpacing: "-0.02em" }}
                      >
                        Real shopper feedback
                      </h2>
                      {data.shopperVoice.themes.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {data.shopperVoice.themes.slice(0, 5).map((t, idx) => (
                            <span
                              key={`${t.label}-${idx}`}
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium"
                              style={{
                                background: t.section === "liked" ? okBg : "#f4f5ef",
                                color: t.section === "liked" ? okInk : ink,
                                border: `1px solid ${
                                  t.section === "liked" ? okBorder : border
                                }`,
                              }}
                            >
                              <span>{t.label}</span>
                              {t.recapCount > 0 ? (
                                <span className="tab-num opacity-75">
                                  · {t.recapCount}
                                </span>
                              ) : null}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      <div className="space-y-2.5">
                        {(data.shopperVoice.quotes.length > 0
                          ? data.shopperVoice.quotes
                          : data.shopperVoice.themes
                              .filter((t) => t.quote)
                              .map((t) => ({
                                section: t.section,
                                label: t.label,
                                quote: t.quote || "",
                              }))
                        )
                          .slice(0, 4)
                          .map((q, idx) => (
                            <blockquote
                              key={`${q.label}-${idx}`}
                              className="rounded-lg px-3.5 py-2.5 m-0"
                              style={{
                                background: "#fafaf6",
                                border: `1px solid ${border}`,
                              }}
                            >
                              <p
                                className="editorial-serif italic text-[15px] leading-snug"
                                style={{ color: ink }}
                              >
                                “{q.quote}”
                              </p>
                              <p
                                className="text-[11px] mt-1 font-medium"
                                style={{ color: muted }}
                              >
                                {q.label || sectionLabel(q.section)}
                              </p>
                            </blockquote>
                          ))}
                      </div>
                    </section>
                  ) : null}
                </div>
              ) : null}

              {/* Curated Field & Shelf Proof Photos */}
              {data.brand?.shelfConceptImageUrl ? (
                <section
                  data-testid="public-pitch-readout-shelf-concept"
                  className="space-y-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <p
                        className="mono text-[11px] uppercase tracking-wider font-semibold"
                        style={{ color: muted }}
                      >
                        Fixture &amp; Merchandising Concept
                      </p>
                      <h2
                        className="editorial-serif text-2xl font-medium"
                        style={{ color: ink }}
                      >
                        Proposed Shelf &amp; Cold-Box Placement
                      </h2>
                    </div>
                    {data.brand.shelfConceptFormat ? (
                      <span
                        className="text-xs font-medium px-2.5 py-0.5 rounded-full"
                        style={{
                          background: "#f4f5ef",
                          color: ink,
                          border: `1px solid ${border}`,
                        }}
                      >
                        {data.brand.shelfConceptFormat}
                      </span>
                    ) : null}
                  </div>
                  <div
                    className="aspect-[16/9] w-full rounded-xl overflow-hidden editorial-photo-frame"
                    style={{
                      background: "#14160f",
                      border: `1px solid ${border}`,
                    }}
                  >
                    <img
                      src={data.brand.shelfConceptImageUrl}
                      alt={`${brandDisplayName || "Brand"} proposed shelf and cold-box placement`}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  </div>
                  {data.brand.shelfConceptNote ? (
                    <p className="text-sm leading-relaxed" style={{ color: muted }}>
                      {data.brand.shelfConceptNote}
                    </p>
                  ) : null}
                </section>
              ) : null}

              {photos.length > 0 ? (
                <section
                  aria-label="In-store field and shelf photos"
                  className="space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2.5 flex-wrap">
                      <h2
                        className="display text-lg font-semibold"
                        style={{ color: ink, letterSpacing: "-0.02em" }}
                      >
                        In-store &amp; shelf proof
                      </h2>
                      <span className="text-xs tab-num" style={{ color: muted }}>
                        {photos.length} verified activation{" "}
                        {photos.length === 1 ? "photo" : "photos"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setGalleryOpen(true)}
                      className="no-print print:hidden px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                      style={{
                        background: "#ffffff",
                        border: `1px solid ${border}`,
                        color: ink,
                      }}
                    >
                      View all {photos.length}{" "}
                      {photos.length === 1 ? "photo" : "photos"}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {photos.slice(0, 6).map((p, idx) => {
                      const overflowCount = Math.max(0, photos.length - 6);
                      const isOverflowTile = idx === 5 && overflowCount > 0;
                      return (
                        <button
                          key={p.id || p.url}
                          type="button"
                          onClick={() =>
                            isOverflowTile
                              ? setGalleryOpen(true)
                              : setLightboxIndex(idx)
                          }
                          aria-label={
                            isOverflowTile
                              ? `View all ${photos.length} photos (${overflowCount} more)`
                              : p.caption ||
                                p.store ||
                                "In-store activation photo"
                          }
                          className="rounded-lg overflow-hidden editorial-photo-frame text-left transition hover:opacity-95 cursor-pointer break-inside-avoid"
                          style={{
                            border: `1px solid ${border}`,
                            background: "#ffffff",
                          }}
                        >
                          <div className="relative">
                            <img
                              src={p.url}
                              alt={
                                p.caption ||
                                p.store ||
                                "In-store activation photo"
                              }
                              className="w-full aspect-[4/3] object-cover"
                              loading="lazy"
                            />
                            {isOverflowTile ? (
                              <span
                                className="no-print print:hidden absolute inset-0 flex items-center justify-center font-semibold text-sm tab-num"
                                style={{
                                  background: "rgba(20, 22, 15, 0.58)",
                                  backdropFilter: "blur(4px)",
                                  WebkitBackdropFilter: "blur(4px)",
                                  color: "#ffffff",
                                }}
                              >
                                +{overflowCount} more
                              </span>
                            ) : null}
                          </div>
                          <div className="p-2.5 space-y-0.5">
                            <p
                              className="text-xs font-semibold truncate"
                              style={{ color: ink }}
                            >
                              {p.store || p.retailer || "Verified retail door"}
                            </p>
                            <p
                              className="text-[11px] tab-num truncate"
                              style={{ color: muted }}
                            >
                              {[p.market, p.eventDate]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {token ? (
                <BuyerNextStepCard
                  kind="pitch"
                  token={token}
                  brandName={brandDisplayName || "this brand"}
                  defaultCompany={data.buyerName || data.retailerFilter}
                  accentHex={accentHex}
                />
              ) : null}

              <footer
                className="pt-4 flex flex-wrap items-center justify-between gap-2 text-xs"
                style={{ borderTop: `1px solid ${border}`, color: muted }}
              >
                <span>
                  Verified field activation data compiled from approved recaps on Spark by Ignite Productions.
                </span>
                {periodLabel ? <span className="tab-num">{periodLabel}</span> : null}
              </footer>
            </div>
          </article>
          </div>
        ) : (
          <div className="space-y-4">
            <div
              ref={deckStageRef}
              onTouchStart={
                viewMode === "deck" && slides.length > 1
                  ? (e) => {
                      const target = e.target as HTMLElement | null;
                      if (
                        target?.closest(
                          'input, textarea, select, button, a, [role="slider"]',
                        )
                      ) {
                        deckSwipeStartRef.current = null;
                        return;
                      }
                      const touch = e.touches[0];
                      if (touch) {
                        deckSwipeStartRef.current = {
                          x: touch.clientX,
                          y: touch.clientY,
                        };
                      }
                    }
                  : undefined
              }
              onTouchEnd={
                viewMode === "deck" && slides.length > 1
                  ? (e) => {
                      const start = deckSwipeStartRef.current;
                      deckSwipeStartRef.current = null;
                      if (!start) return;
                      const touch = e.changedTouches[0];
                      if (!touch) return;
                      const dx = touch.clientX - start.x;
                      const dy = touch.clientY - start.y;
                      if (
                        Math.abs(dx) >= 48 &&
                        Math.abs(dx) > Math.abs(dy) * 1.25
                      ) {
                        if (dx < 0) {
                          setActiveSlide((i) =>
                            Math.min(slides.length - 1, i + 1),
                          );
                        } else {
                          setActiveSlide((i) => Math.max(0, i - 1));
                        }
                      }
                    }
                  : undefined
              }
              className={
                presenting
                  ? "fixed inset-0 z-50 overflow-y-auto p-4 sm:p-8 flex flex-col justify-between gap-4"
                  : "space-y-4"
              }
              style={
                presenting
                  ? { background: "var(--spark-bg, #f6f6f2)" }
                  : undefined
              }
            >
              {presenting ? (
                <div className="no-print print:hidden w-full max-w-5xl mx-auto flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="mono text-xs font-semibold tab-num"
                      style={{ color: ink }}
                    >
                      {clampedSlide + 1} / {slides.length}
                    </span>
                    <span
                      className="text-xs font-medium truncate"
                      style={{ color: muted }}
                    >
                      {slides[clampedSlide]?.title || data.title || "Buyer Pitch Deck"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {slides.length > 1 ? (
                      <>
                        <button
                          type="button"
                          aria-label="Previous slide"
                          disabled={clampedSlide <= 0}
                          onClick={() => setActiveSlide((i) => Math.max(0, i - 1))}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-full disabled:opacity-35 cursor-pointer"
                          style={{
                            background: "#ffffff",
                            border: `1px solid ${border}`,
                            color: ink,
                          }}
                        >
                          <ChevronLeft size={15} />
                        </button>
                        <button
                          type="button"
                          aria-label="Next slide"
                          disabled={clampedSlide >= slides.length - 1}
                          onClick={() =>
                            setActiveSlide((i) => Math.min(slides.length - 1, i + 1))
                          }
                          className="inline-flex items-center justify-center w-8 h-8 rounded-full disabled:opacity-35 cursor-pointer"
                          style={{
                            background: "#ffffff",
                            border: `1px solid ${border}`,
                            color: ink,
                          }}
                        >
                          <ChevronRight size={15} />
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      onClick={handleTogglePresent}
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer"
                      style={{
                        background: "#14160f",
                        color: "#ffffff",
                        border: "1px solid #14160f",
                      }}
                    >
                      <Minimize2 size={12.5} strokeWidth={2} aria-hidden="true" />
                      <span>Exit fullscreen</span>
                    </button>
                  </div>
                </div>
              ) : null}

              <div
                className={
                  presenting
                    ? "w-full max-w-5xl mx-auto my-auto space-y-6"
                    : "space-y-6"
                }
              >
                {slides.map((slide, idx) => renderSlideCard(slide, idx))}
              </div>

              {viewMode === "deck" && slides.length === 1 && !presenting ? (
                <div className="no-print print:hidden flex justify-end">
                  <button
                    type="button"
                    onClick={handleTogglePresent}
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                    style={{
                      background: "#ffffff",
                      color: ink,
                      border: `1px solid ${border}`,
                    }}
                  >
                    <Maximize2 size={12.5} strokeWidth={2} aria-hidden="true" />
                    <span>Present</span>
                  </button>
                </div>
              ) : null}

              {viewMode === "deck" && slides.length > 1 ? (
                <div className={presenting ? "w-full max-w-5xl mx-auto" : undefined}>
                  <PitchSlideFilmstrip
                    slides={slides}
                    activeSlide={clampedSlide}
                    onSelect={setActiveSlide}
                    accentHex={accentHex}
                    coverImageUrl={data.brand?.pitchCoverImageUrl}
                    shelfConceptImageUrl={data.brand?.shelfConceptImageUrl}
                    presenting={presenting}
                    onTogglePresent={handleTogglePresent}
                  />
                </div>
              ) : null}
            </div>

            {token ? (
              <BuyerNextStepCard
                kind="pitch"
                token={token}
                brandName={brandDisplayName || "this brand"}
                defaultCompany={data.buyerName || data.retailerFilter}
                accentHex={accentHex}
              />
            ) : null}
          </div>
        )}

        <SharedPhotoGallerySheet
          open={galleryOpen}
          onClose={() => setGalleryOpen(false)}
          title={`${brandDisplayName || "Brand"} · In-store & shelf photos`}
          photos={galleryPhotos}
          onSelectPhoto={(idx) => setLightboxIndex(idx)}
        />

        {lightboxIndex !== null && lightbox[lightboxIndex] && (
          <PhotoLightbox
            photos={lightbox}
            index={lightboxIndex}
            onClose={() => setLightboxIndex(null)}
            onStep={setLightboxIndex}
          />
        )}
      </main>
    </RecapDocument>
  );
};

export default PublicPitch;
