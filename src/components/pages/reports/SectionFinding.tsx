/** The plain sentence a results section opens with, right under its title. */
export const SectionFinding: React.FC<{ text: string | null | undefined }> = ({ text }) =>
  text ? (
    <p className="spark-section-finding tab-num" data-section-finding>
      {text}
    </p>
  ) : null;
