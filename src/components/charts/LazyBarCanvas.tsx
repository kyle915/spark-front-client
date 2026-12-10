import "@/lib/sparkChartRegister";
import { forwardRef } from "react";
import type { Chart as ChartJS } from "chart.js";
import { Bar, type ChartProps } from "react-chartjs-2";

export type LazyBarCanvasProps = Omit<ChartProps<"bar">, "type">;

const LazyBarCanvas = forwardRef<ChartJS<"bar"> | undefined, LazyBarCanvasProps>(
  function LazyBarCanvas(props, ref) {
    return <Bar ref={ref} {...props} />;
  },
);

export default LazyBarCanvas;
