import { useNavigate } from "react-router";
import { LeafTabs } from "@/motion/LeafTabs";

const PROGRAM_OPTIONS = [
  { key: "retail" as const, label: "Retail sampling" },
  { key: "field" as const, label: "Plans" },
] as const;

/** Retail sampling and field marketing are separate programs. */
export default function ProgramSwitch({
  active,
}: {
  active: "retail" | "field";
}) {
  const navigate = useNavigate();

  return (
    <LeafTabs
      ariaLabel="Program"
      size="sm"
      value={active}
      onChange={(next) => {
        if (next === active) return;
        navigate(next === "retail" ? "/requests/list" : "/field-marketing");
      }}
      options={PROGRAM_OPTIONS}
    />
  );
}
