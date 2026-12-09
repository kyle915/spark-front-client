import { COVERAGE_MARK, coveragePinSvg } from "@/shared/map/markerIcons";
import type { CoverageClass } from "@/shared/map/accountCoverage";
import { prospectPinSvg } from "./accountMapPinSvg";

const LEGEND: ReadonlyArray<CoverageClass> = [
  "never_visited",
  "sampled",
  "repeat",
];

export function CoverageMark({
  coverage,
  size = 16,
}: {
  coverage: CoverageClass;
  size?: number;
}) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: "block",
        flexShrink: 0,
        width: size,
        height: size,
        lineHeight: 0,
      }}
      dangerouslySetInnerHTML={{ __html: coveragePinSvg(coverage, size) }}
    />
  );
}

export function CoverageLegend({
  showingProspects = false,
  pinColorMode = "status",
}: {
  showingProspects?: boolean;
  pinColorMode?: "status" | "health";
}) {
  if (pinColorMode === "health") {
    const items: Array<{ label: string; color: string }> = [
      { label: "Active / Repeat healthy", color: "#2b4c08" },
      { label: "Overdue (>60d)", color: "#b45309" },
      { label: "OOS / Reorder signal", color: "#c2410c" },
      { label: "Unvisited door", color: "#6b7280" },
    ];
    return (
      <ul
        className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs"
        style={{ color: "var(--spark-text-secondary)" }}
      >
        {items.map((item) => (
          <li key={item.label} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block w-3 h-3 rounded-full shrink-0"
              style={{ background: item.color, border: "1.5px solid #ffffff" }}
            />
            <span>{item.label}</span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs"
      style={{ color: "var(--spark-text-secondary)" }}
      aria-label="What the pins mean"
    >
      {LEGEND.map((cls) => (
        <li key={cls} className="inline-flex items-center gap-1.5">
          <CoverageMark coverage={cls} />
          {COVERAGE_MARK[cls].label}
        </li>
      ))}
      {showingProspects ? (
        <li className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            style={{ display: "block", width: 16, height: 16, lineHeight: 0 }}
            dangerouslySetInnerHTML={{ __html: prospectPinSvg(16) }}
          />
          Unpitched nearby door
        </li>
      ) : null}
    </ul>
  );
}
