import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A table that may be wider than its card. While there is more to the side the
 * edge fades and a line says so; on paper the whole table shows.
 */
export const ScrollTable: React.FC<{ className?: string; children: ReactNode }> = ({
  className = "",
  children,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [wide, setWide] = useState(false);
  const [more, setMore] = useState(false);

  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const read = () => {
      const hidden = box.scrollWidth - box.clientWidth;
      setWide(hidden > 1);
      setMore(hidden - box.scrollLeft > 1);
    };
    read();
    box.addEventListener("scroll", read, { passive: true });
    if (typeof ResizeObserver === "undefined") return () => box.removeEventListener("scroll", read);
    const sizes = new ResizeObserver(read);
    sizes.observe(box);
    if (box.firstElementChild) sizes.observe(box.firstElementChild);
    return () => {
      box.removeEventListener("scroll", read);
      sizes.disconnect();
    };
  }, []);

  return (
    <>
      <div
        ref={ref}
        data-more={more || undefined}
        className={`spark-wide-table ${className}`.trim()}
        {...(wide ? { role: "group", "aria-label": "Table, scrolls sideways", tabIndex: 0 } : {})}
      >
        {children}
      </div>
      {wide ? (
        <p className="text-xs m-0 mt-2 print:hidden" style={{ color: "var(--spark-text-meta)" }}>
          Scroll sideways to see every column.
        </p>
      ) : null}
    </>
  );
};

export default ScrollTable;
