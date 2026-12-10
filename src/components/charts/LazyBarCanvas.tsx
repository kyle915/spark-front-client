import "@/lib/sparkChartRegister";
import { Bar } from "react-chartjs-2";
import type { ComponentProps } from "react";

export type LazyBarCanvasProps = ComponentProps<typeof Bar>;

export default function LazyBarCanvas(props: LazyBarCanvasProps) {
  return <Bar {...props} />;
}
