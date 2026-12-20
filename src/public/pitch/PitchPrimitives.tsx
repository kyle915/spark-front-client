import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { RecapPhotoImg } from "@/recap/RecapPhotoImg";
import type { PitchSlideDescriptor } from "./pitchDeckTypes";

const muted = "var(--recap-muted, #5c6154)";
const ink = "var(--recap-text, #14160f)";
const okInk = "#2b4c08";
const okBg = "#ebf3e1";
const okBorder = "rgba(43, 76, 8, 0.24)";

export function PitchMicroBar({
  pct,
  color,
  kind,
}: {
  pct: number;
  color: string;
  kind: string;
}) {
  if (pct <= 0) return null;
  return (
    <span
      aria-hidden="true"
      data-pitch-microbar={kind}
      className="block w-full h-1 rounded-full mt-1 overflow-hidden"
      style={{ background: "#e8eae1" }}
    >
      <span
        className="block h-full rounded-full"
        style={{ width: `${pct}%`, background: color }}
      />
    </span>
  );
}

export function PitchSortTh({
  label,
  active,
  dir,
  align = "right",
  onClick,
  className = "",
}: {
  label: string;
  active: boolean;
  dir: "asc" | "desc";
  align?: "left" | "right";
  onClick: () => void;
  className?: string;
}) {
  const ariaSort: "ascending" | "descending" | "none" = active
    ? dir === "asc"
      ? "ascending"
      : "descending"
    : "none";
  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      className={`py-2.5 px-3 font-semibold select-none ${
        align === "right" ? "text-right" : "text-left"
      } ${className}`.trim()}
    >
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1 cursor-pointer transition hover:opacity-80 ${
          align === "right" ? "flex-row-reverse" : ""
        }`}
        style={{ color: active ? ink : muted }}
      >
        <span>{label}</span>
        {active ? (
          dir === "asc" ? (
            <ArrowUp size={11} strokeWidth={2.2} aria-hidden />
          ) : (
            <ArrowDown size={11} strokeWidth={2.2} aria-hidden />
          )
        ) : (
          <ArrowUpDown size={11} strokeWidth={1.7} className="opacity-45" aria-hidden />
        )}
      </button>
    </th>
  );
}

export function MiniSlidePreview({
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
          <RecapPhotoImg
            key={p.id || `${p.url}-${idx}`}
            displayUrl={p.url}
            rawUrl={p.url}
            width={400}
            alt=""
            className="w-full h-full rounded-[4px]"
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
          <div className="col-span-5 h-full rounded-[4px] overflow-hidden bg-recap-text">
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
        <div className="h-10 w-full rounded-[4px] overflow-hidden bg-recap-text">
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
