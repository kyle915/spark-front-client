import "@/lib/sparkChartRegister";
import { forwardRef } from "react";
import type { Chart as ChartJS } from "chart.js";
import { Line, type ChartProps } from "react-chartjs-2";

export type LazyLineCanvasProps = Omit<ChartProps<"line">, "type">;

const LazyLineCanvas = forwardRef<ChartJS<"line"> | undefined, LazyLineCanvasProps>(
  function LazyLineCanvas(props, ref) {
    return <Line ref={ref} {...props} />;
  },
);

export default LazyLineCanvas;
