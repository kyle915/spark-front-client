/** Holds a Today card's place while it loads, so the page below does not jump. */
const TodayCardSkeleton: React.FC<{ label: string }> = ({ label }) => (
  <div
    aria-busy="true"
    aria-label={`Loading ${label}`}
    data-rail-card=""
    className="spark-card p-5 space-y-4"
    style={{ minHeight: 420 }}
  >
    <div className="skeleton-block" style={{ height: 18, width: "50%" }} />
    {Array.from({ length: 6 }, (_, i) => (
      <div key={i} className="skeleton-block" style={{ height: 36, width: "100%" }} />
    ))}
  </div>
);

export default TodayCardSkeleton;
