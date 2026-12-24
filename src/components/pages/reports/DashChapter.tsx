import { useEffect, useRef, useState } from "react";

/** True when anything between this heading and the next one takes up space. */
function leadsSomewhere(heading: HTMLElement): boolean {
  for (let next = heading.nextElementSibling; next; next = next.nextElementSibling) {
    if (next.matches("[data-dash-chapter]")) return false;
    if (next.getBoundingClientRect().height > 0) return true;
  }
  return false;
}

/**
 * Opens a stretch of the dashboard with one large heading. The sections under
 * it stay as they are, and a chapter whose sections all have nothing to show
 * drops its heading too.
 */
export const DashChapter: React.FC<{ title: string }> = ({ title }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [empty, setEmpty] = useState(false);
  useEffect(() => {
    const heading = ref.current;
    const page = heading?.parentElement;
    if (!heading || !page || typeof ResizeObserver === "undefined") return;
    // Sections fill in as they are reached, and the page grows with them.
    const observer = new ResizeObserver(() => setEmpty(!leadsSomewhere(heading)));
    observer.observe(page);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} data-dash-chapter className="spark-chapter" hidden={empty}>
      <h2 className="spark-section-title spark-section-title--chapter">{title}</h2>
    </div>
  );
};

export default DashChapter;
