/** One line at the top of the paper, for a page printed before all of it was there. */
export const PrintNote = ({ text }: { text: string | null }) =>
  text ? (
    <p role="note" className="hidden print:block text-sm font-semibold m-0 mb-3 text-spark-text">
      {text}
    </p>
  ) : null;

export default PrintNote;
