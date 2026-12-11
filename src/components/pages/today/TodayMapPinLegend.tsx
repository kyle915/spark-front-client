import { phoneDotSvg } from "@/shared/map/markerIcons";
import { LEGEND_ORDER, STATUS_META, type EventStatus } from "./todayMap";
import { statusPinSvg } from "./statusPinSvg";

/**
 * Pure-SVG status marks & legend for Today, extracted out of `TodayMapView.tsx`
 * so `SparkToday.tsx` can render list rows and the legend without pulling
 * `@vis.gl/react-google-maps` into the initial Today chunk.
 */

/** The status mark: used on the map, in the legend, in list rows, on cards.
 *  One drawing (statusPinSvg.ts) for all of them. */
export function StatusPin({
  status,
  size = 28,
}: {
  status: EventStatus;
  size?: number;
}) {
  return (
    <span
      aria-hidden="true"
      style={{ display: "block", flexShrink: 0, width: size, height: size, lineHeight: 0 }}
      // Our own fixed SVG text built from a status and a number; no user input.
      dangerouslySetInnerHTML={{ __html: statusPinSvg(status, size) }}
    />
  );
}

function PhoneDot({ size = 12 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ display: "block", flexShrink: 0, width: size, height: size, lineHeight: 0 }}
      dangerouslySetInnerHTML={{ __html: phoneDotSvg(size) }}
    />
  );
}

export function MapLegend({ showPhones }: { showPhones: boolean }) {
  return (
    <ul
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs"
      style={{ color: "var(--spark-text-secondary)" }}
      aria-label="What the pins mean"
    >
      {LEGEND_ORDER.map((status) => (
        <li key={status} className="inline-flex items-center gap-1.5">
          <StatusPin status={status} size={16} />
          {STATUS_META[status].label}
        </li>
      ))}
      {showPhones ? (
        <li className="inline-flex items-center gap-1.5">
          <PhoneDot size={12} />
          Ambassador's phone
        </li>
      ) : null}
    </ul>
  );
}
