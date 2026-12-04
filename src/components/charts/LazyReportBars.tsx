import { useMemo } from "react";
import "@/lib/sparkChartRegister";
import type { Chart as ChartJS, ChartOptions } from "chart.js";
import { Bar } from "react-chartjs-2";
import { labelsEveryRow } from "@/lib/chartRows";
import { barSeries, chartOptions, valueLabels } from "@/lib/sparkChart";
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
  onHoverIndex,
  attachBarRef,
}: {
  labels: string[];
  values: number[];
  hoveredIndex: number | null;
  onHoverIndex: (idx: number | null) => void;
  attachBarRef: (
    instance: ChartJS<"bar", number[], string> | null | undefined,
  ) => void;
}) {
  const appearance = useAppearance();
  const data = useMemo(() => {
    void appearance;
    return {
      labels,
      datasets: [barSeries({ label: "Requests created", data: values })],
    };
  }, [labels, values, appearance]);

  const options = useMemo<ChartOptions<"bar">>(() => {
    void appearance;
    const base = chartOptions<"bar">();
    return {
      ...base,
      onHover: (event, elements) => {
        if (event.type === "mouseout" || elements.length === 0) {
          onHoverIndex(null);
          return;
        }
        const idx = elements[0]?.index;
        onHoverIndex(typeof idx === "number" ? idx : null);
      },
    };
  }, [appearance, onHoverIndex]);

  void hoveredIndex;
  return <Bar ref={attachBarRef} data={data} options={options} />;
}
