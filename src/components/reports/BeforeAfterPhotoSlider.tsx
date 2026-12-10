import React, { useState } from "react";
import { MoveHorizontal } from "lucide-react";
import RecapPhotoImg from "@/recap/RecapPhotoImg";

export interface BeforeAfterPhotoSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeDate?: string | null;
  afterDate?: string | null;
  storeName?: string;
  firstFacings?: number | null;
  latestFacings?: number | null;
  facingsDelta?: number | null;
  visitCount?: number | null;
  lightTheme?: boolean;
}

function formatSliderDate(iso?: string | null): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return iso;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "2-digit",
  });
}

export const BeforeAfterPhotoSlider: React.FC<BeforeAfterPhotoSliderProps> = ({
  beforeUrl,
  afterUrl,
  beforeDate,
  afterDate,
  storeName = "Store",
  firstFacings,
  latestFacings,
  facingsDelta,
  visitCount,
  lightTheme = false,
}) => {
  const [splitPct, setSplitPct] = useState<number>(50);
  const borderCol = lightTheme ? "#e2e4d8" : "var(--spark-border)";
  const textCol = lightTheme ? "#14160f" : "var(--spark-text)";
  const metaCol = lightTheme ? "#5c6154" : "var(--spark-text-meta)";

  const beforeShort = formatSliderDate(beforeDate);
  const afterShort = formatSliderDate(afterDate);
  const computedDelta =
    facingsDelta ??
    (firstFacings != null && latestFacings != null
      ? latestFacings - firstFacings
      : null);

  return (
    <div className="space-y-2.5">
      <div
        className="relative w-full aspect-[4/3] rounded-xl overflow-hidden select-none"
        style={{
          border: `1px solid ${borderCol}`,
          background: "#14160F",
        }}
      >
        <RecapPhotoImg
          displayUrl={afterUrl}
          rawUrl={afterUrl}
          width={800}
          preferDirectThumb
          eager
          fit="contain"
          darkSurface
          alt={`Latest shelf at ${storeName}${afterShort ? ` (${afterShort})` : ""}`}
          className="absolute inset-0 w-full h-full"
        />
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
        >
          <RecapPhotoImg
            displayUrl={beforeUrl}
            rawUrl={beforeUrl}
            width={800}
            preferDirectThumb
            eager
            fit="contain"
            darkSurface
            alt={`Earlier shelf at ${storeName}${beforeShort ? ` (${beforeShort})` : ""}`}
            className="w-full h-full"
          />
        </div>
        <div
          aria-hidden
          className="absolute top-0 bottom-0 w-[2px] pointer-events-none"
          style={{
            left: `${splitPct}%`,
            background: "#ffffff",
            boxShadow: "0 0 8px rgba(0,0,0,0.45)",
          }}
        >
          <div
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full flex items-center justify-center"
            style={{
              background: "#ffffff",
              color: "#14160F",
              boxShadow: "0 2px 8px rgba(0,0,0,0.35)",
            }}
          >
            <MoveHorizontal size={15} />
          </div>
        </div>
        <span
          className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
          style={{
            background: "rgba(20, 22, 15, 0.8)",
            color: "#ffffff",
          }}
        >
          Before{beforeShort ? ` · ${beforeShort}` : ""}
          {firstFacings != null ? ` (${firstFacings} facings)` : ""}
        </span>
        <span
          className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
          style={{
            background: "rgba(20, 22, 15, 0.8)",
            color: "#ffffff",
          }}
        >
          Latest{afterShort ? ` · ${afterShort}` : ""}
          {latestFacings != null ? ` (${latestFacings} facings)` : ""}
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={splitPct}
          aria-label={`Before and after shelf photo comparison slider for ${storeName}`}
          onChange={(e) => setSplitPct(Number(e.target.value))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize m-0"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span style={{ color: metaCol }}>
          Drag handle to compare earliest vs. latest verified shelf audit
          {visitCount && visitCount >= 2 ? ` (${visitCount} shelf visits)` : ""}
        </span>
        {firstFacings != null && latestFacings != null ? (
          <span
            className="font-semibold tab-num px-2 py-0.5 rounded-full"
            style={
              computedDelta != null && computedDelta > 0
                ? {
                    background: lightTheme ? "#ebf3e1" : "var(--spark-ok-bg)",
                    color: lightTheme ? "#2b4c08" : "var(--spark-ok-ink)",
                    border: `1px solid ${lightTheme ? "rgba(43,76,8,0.24)" : "var(--spark-ok-border)"}`,
                  }
                : {
                    background: lightTheme ? "#f4f5ef" : "var(--spark-surface-2)",
                    color: textCol,
                    border: `1px solid ${borderCol}`,
                  }
            }
          >
            Facings {firstFacings} → {latestFacings}
            {computedDelta != null && computedDelta !== 0
              ? ` (${computedDelta > 0 ? `+${computedDelta}` : computedDelta})`
              : ""}
          </span>
        ) : null}
      </div>
    </div>
  );
};

export default BeforeAfterPhotoSlider;
