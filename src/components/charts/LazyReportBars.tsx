import { useMemo } from "react";
import "@/lib/sparkChartRegister";
import type { Chart as ChartJS, ChartOptions } from "chart.js";
import { Bar } from "react-chartjs-2";
import { labelsEveryRow } from "@/lib/chartRows";
import {
  barSeries,
  chartInk,
  chartOptions,
  chartQuiet,
  valueLabels,
} from "@/lib/sparkChart";
import { useAppearance } from "@/theme/appearance";

const everyValue = valueLabels("all");

export function LazyRankedBars({
  label,
  rows,
}: {
  label: string;
  rows: ReadonlyArray<{ label: string; value: number }>;
}) {
  useAppearance();
  return (
    <Bar
      data={{
        labels: rows.map((r) => r.label),
        datasets: [
          barSeries({
            label,
            data: rows.map((r) => r.value),
            horizontal: true,
          }),
        ],
      }}
      options={chartOptions<"bar">({ horizontal: true })}
      plugins={labelsEveryRow(rows.length) ? [everyValue] : []}
    />
  );
}

export function LazyEventsPerWeekBar({
  labels,
  values,
  hoveredIndex,
  selectedIndex = null,
  onHoverIndex,
  onSelectWeek,
  attachBarRef,
}: {
  labels: string[];
  values: number[];
  hoveredIndex: number | null;
  selectedIndex?: number | null;
  onHoverIndex: (idx: number | null) => void;
  onSelectWeek?: (idx: number, label: string, value: number) => void;
  attachBarRef: (
    instance: ChartJS<"bar", number[], string> | null | undefined,
  ) => void;
}) {
  const appearance = useAppearance();
  const activeIndex = hoveredIndex ?? selectedIndex;
  const data = useMemo(() => {
    void appearance;
    const ink = chartInk();
    const quiet = chartQuiet();
    const baseSeries = barSeries({ label: "Requests created", data: values });
    return {
      labels,
      datasets: [
        {
          ...baseSeries,
          data: values,
          backgroundColor:
            activeIndex === null
              ? ink
              : values.map((_, idx) => (idx === activeIndex ? ink : quiet)),
        },
      ],
    };
  }, [labels, values, activeIndex, appearance]);

  const options = useMemo<ChartOptions<"bar">>(() => {
    void appearance;
    // RequestsPerWeekCard pairs this chart with <ChartHeadlineMetric> scrub readout;
    // suppress the floating tooltip so it never overlaps the active scrubbed bar.
    const base = chartOptions<"bar">({ externalTooltip: false });
    return {
      ...base,
      plugins: {
        ...base.plugins,
        tooltip: {
          ...base.plugins?.tooltip,
          enabled: false,
          external: () => {},
        },
      },
      onHover: (event, elements, chart) => {
        if (chart?.canvas) {
          chart.canvas.style.cursor = elements.length > 0 ? "pointer" : "default";
        }
        if (event.type === "mouseout" || elements.length === 0) {
          onHoverIndex(null);
          return;
        }
        const idx = elements[0]?.index;
        onHoverIndex(typeof idx === "number" ? idx : null);
      },
      onClick: (_event, elements) => {
        const idx = elements[0]?.index;
        if (typeof idx === "number" && idx >= 0 && idx < labels.length) {
          onSelectWeek?.(idx, labels[idx] ?? "", values[idx] ?? 0);
        }
      },
    };
  }, [appearance, onHoverIndex, onSelectWeek, labels, values]);

  return <Bar ref={attachBarRef} data={data} options={options} />;
}
