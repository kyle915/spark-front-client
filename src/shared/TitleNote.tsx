import SparkInfoTip from "@/shared/SparkInfoTip";
import { useInPhoneFold } from "@/shared/foldOnPhone";

/**
 * How a section is counted, behind the info button beside its title. The title
 * of an opened phone section is on its row already, so there the button says
 * what it is. Paper has no buttons: it prints the words.
 */
export const TitleNote: React.FC<{ note: string; label?: string }> = ({
  note,
  label = "How this is counted",
}) => {
  const inFold = useInPhoneFold();
  return (
    <>
      <SparkInfoTip
        note={note}
        label={label}
        text={inFold ? label : undefined}
        className="print:hidden"
      />
      <span className="spark-section-note hidden print:block basis-full">{note}</span>
    </>
  );
};
