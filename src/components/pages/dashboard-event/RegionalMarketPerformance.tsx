import { memo, useState } from "react";
import { MapPin } from "lucide-react";
import ChartCard from "@/components/charts/ChartCard";

type RegionRow = {
  rm: string;
  events: number;
  consumers: number;
  engaged: number;
  willing: number;
  intent: number;
};

export default memo(function RegionalMarketPerformance({
  data,
  rowsPerPage = 7,
}: {
  data: RegionRow[];
  rowsPerPage?: number;
}) {
  const [page, setPage] = useState(1);
  const hasData = data.length > 0;

  const totalPages = Math.ceil(data.length / rowsPerPage);
  const start = (page - 1) * rowsPerPage;
  const end = start + rowsPerPage;
  const pageRows = data.slice(start, end);

  return (
    <ChartCard
      title="Regional Market Performance"
      icon={MapPin}
      iconColor="text-red-500"
      className="w-full"
      fixedHeight
    >
      {!hasData ? (
        <div
          className="rounded-xl p-6 text-center text-sm"
          style={{
            border: "1px dashed var(--spark-border)",
            background: "var(--spark-surface-2)",
            color: "var(--spark-text-meta)",
          }}
        >
          No data available.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse" style={{ color: "var(--spark-text)" }}>
              <thead className="spark-sticky-thead">
                <tr
                  className="text-xs font-semibold text-left"
                  style={{
                    background: "var(--spark-surface-2)",
                    borderBottom: "1px solid var(--spark-border)",
                    color: "var(--spark-text-meta)",
                  }}
                >
                  <th className="px-3 py-2.5">RM</th>
                  <th className="px-3 py-2.5">Events</th>
                  <th className="px-3 py-2.5">Consumers</th>
                  <th className="px-3 py-2.5">Engaged Consumers</th>
                  <th className="px-3 py-2.5">Willing to Purchase</th>
                  <th className="px-3 py-2.5">Intent</th>
                </tr>
              </thead>

              <tbody>
                {pageRows.map((r, idx) => (
                  <tr
                    key={r.rm}
                    className="spark-row-hover transition-colors"
                    style={{
                      borderBottom:
                        idx < pageRows.length - 1
                          ? "1px solid var(--spark-hairline, var(--spark-border))"
                          : undefined,
                    }}
                  >
                    <td className="px-3 py-2.5">{r.rm}</td>
                    <td className="px-3 py-2.5 tab-num">{r.events}</td>
                    <td className="px-3 py-2.5 tab-num">{r.consumers.toLocaleString()}</td>
                    <td className="px-3 py-2.5 tab-num">{r.engaged.toLocaleString()}</td>
                    <td className="px-3 py-2.5 tab-num">{r.willing.toLocaleString()}</td>
                    <td className="px-3 py-2.5 tab-num">
                      <span
                        className={`chip chip-sm ${
                          r.intent >= 75
                            ? "chip-lime"
                            : r.intent >= 65
                              ? "chip-sky"
                              : "chip-gold"
                        }`}
                      >
                        {r.intent}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div
            className="mt-4 flex items-center justify-between text-xs"
            style={{ color: "var(--spark-text-meta)" }}
          >
            <button
              type="button"
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              disabled={page === 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>

            <span className="tab-num">
              Page <strong style={{ color: "var(--spark-text)" }}>{page}</strong> of {totalPages}
            </span>

            <button
              type="button"
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              disabled={page === totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </button>
          </div>
        </>
      )}
    </ChartCard>
  );
});
