import "@/lib/sparkChartRegister";
import { Line } from "react-chartjs-2";
import type { ComponentProps } from "react";

export type LazyLineCanvasProps = ComponentProps<typeof Line>;

export default function LazyLineCanvas(props: LazyLineCanvasProps) {
  return <Line {...props} />;
}
