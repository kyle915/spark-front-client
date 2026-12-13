import { LeafTabs } from "@/motion/LeafTabs";
import type { DashboardProgram } from "./useDashboardProgram";

const PROGRAM_OPTIONS = [
  { key: "retail" as const, label: "Retail sampling" },
  { key: "field" as const, label: "Field marketing" },
] as const;

export default function DashboardProgramSwitch({
  program,
  onChange,
}: {
  program: DashboardProgram;
  onChange: (next: DashboardProgram) => void;
}) {
  return (
    <LeafTabs
      ariaLabel="Program"
      size="sm"
      value={program}
      onChange={onChange}
      options={PROGRAM_OPTIONS}
    />
  );
}
