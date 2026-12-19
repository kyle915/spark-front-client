import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, BadgeDollarSign, Download } from "lucide-react";
import {
  downloadCsvFile,
  escapeCsvCell,
  sanitizeCsvFilename,
} from "@/public/pitch/pitchCsvExport";

export interface MarketData {
  market: string;
  consumers: number;
  purchases: number;
  conversion: number;
  demos: number;
  efficiency: number;
}

interface Props {
  data: MarketData[];
}

export function MarketTable({ data }: Props) {
  const [globalFilter, setGlobalFilter] = useState("");
  const [filterType, setFilterType] = useState("none");
  const [sortKey, setSortKey] = useState<keyof MarketData>("market");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }
      if (searchRef.current) {
        e.preventDefault();
        searchRef.current.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filteredData = useMemo(() => {
    let d = [...data];
    const sortBy = (key: keyof MarketData) => {
      d = d.sort((a, b) => {
        const first = a[key];
        const second = b[key];
        if (typeof first === "number" && typeof second === "number") {
          return sortDir === "asc" ? first - second : second - first;
        }
        return sortDir === "asc"
          ? String(first).localeCompare(String(second))
          : String(second).localeCompare(String(first));
      });
    };

    if (filterType === "top-efficiency")
      d = d.sort((a, b) => b.efficiency - a.efficiency).slice(0, 10);
    if (filterType === "top-conversion")
      d = d.sort((a, b) => b.conversion - a.conversion).slice(0, 10);
    if (filterType === "top-purchases")
      d = d.sort((a, b) => b.purchases - a.purchases).slice(0, 10);

    sortBy(sortKey);
    return d.filter((m) =>
      m.market.toLowerCase().includes(globalFilter.toLowerCase()),
    );
  }, [data, filterType, globalFilter, sortDir, sortKey]);

  const toggleSort = (key: keyof MarketData) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "market" ? "asc" : "desc");
    }
  };

  const sortIcon = (key: keyof MarketData) => {
    if (sortKey !== key) return null;
    return sortDir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />;
  };

  const totals = useMemo(() => {
    const consumers = filteredData.reduce((s, r) => s + r.consumers, 0);
    const purchases = filteredData.reduce((s, r) => s + r.purchases, 0);
    const demos = filteredData.reduce((s, r) => s + r.demos, 0);
    const conversion = consumers > 0 ? Math.round((purchases / consumers) * 1000) / 10 : 0;
    const avgEff =
      filteredData.length > 0
        ? Math.round(
            (filteredData.reduce((s, r) => s + r.efficiency, 0) / filteredData.length) * 10,
          ) / 10
        : 0;
    return { consumers, purchases, demos, conversion, avgEff };
  }, [filteredData]);

  const exportCsv = () => {
    const rows: unknown[][] = [
      ["Market", "Consumers", "Purchases", "Conversion %", "Demos", "Efficiency %"],
      ...filteredData.map((r) => [
        r.market,
        r.consumers,
        r.purchases,
        r.conversion,
        r.demos,
        r.efficiency,
      ]),
    ];
    downloadCsvFile(
      sanitizeCsvFilename("market-performance", filterType),
      rows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n"),
    );
  };

  return (
    <div className="spark-card p-6 transition-all duration-300">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <BadgeDollarSign style={{ color: "var(--spark-ok-ink)" }} size={24} strokeWidth={1.75} aria-hidden="true" />
          <h2 className="display text-xl md:text-2xl font-bold m-0" style={{ color: "var(--spark-text)" }}>
            Market Performance Analysis
          </h2>
        </div>
        <button
          type="button"
          disabled={filteredData.length === 0}
          onClick={exportCsv}
          className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <Download size={13} aria-hidden />
          Export CSV
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between mb-6">
        <select
          aria-label="Filter markets"
          className="spark-input w-full sm:w-1/3 rounded-lg px-3 py-2 text-sm cursor-pointer"
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
        >
          <option value="none">All Markets</option>
          <option value="top-efficiency">Top 10 by Efficiency</option>
          <option value="top-conversion">Top 10 by Conversion</option>
          <option value="top-purchases">Top 10 by Purchases</option>
        </select>
        <input
          ref={searchRef}
          type="search"
          aria-label="Search markets"
          placeholder="Search markets… (/)"
          value={globalFilter}
          onChange={(e) => setGlobalFilter(e.target.value)}
          className="spark-input w-full sm:w-1/3 rounded-lg px-3 py-2 text-sm"
        />
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead className="spark-sticky-thead">
            <tr
              style={{
                background: "var(--spark-surface-2)",
                borderBottom: "1px solid var(--spark-border)",
              }}
            >
              {(
                [
                  ["market", "Market"],
                  ["consumers", "Consumers"],
                  ["purchases", "Purchases"],
                  ["conversion", "Conversion"],
                  ["demos", "Demos"],
                  ["efficiency", "Efficiency"],
                ] as const
              ).map(([key, label]) => (
                <th
                  key={key}
                  aria-sort={
                    sortKey === key
                      ? sortDir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className="px-3 py-2.5 text-left text-xs font-semibold whitespace-nowrap"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort(key)}
                    className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 font-semibold text-inherit hover:text-[var(--spark-text)] transition-colors"
                  >
                    {label} {sortIcon(key)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredData.map((row, idx) => (
              <tr
                key={row.market}
                className="spark-row-hover transition-colors"
                style={{
                  borderBottom:
                    idx < filteredData.length - 1
                      ? "1px solid var(--spark-hairline, var(--spark-border))"
                      : undefined,
                  color: "var(--spark-text)",
                }}
              >
                <td className="py-2.5 px-3">{row.market}</td>
                <td className="py-2.5 px-3 tab-num">{row.consumers.toLocaleString("en-US")}</td>
                <td className="py-2.5 px-3 tab-num">{row.purchases.toLocaleString("en-US")}</td>
                <td className="py-2.5 px-3 tab-num">
                  <span
                    className={`chip chip-sm ${
                      row.conversion >= 25
                        ? "chip-lime"
                        : row.conversion >= 20
                          ? "chip-sky"
                          : "chip-muted"
                    }`}
                  >
                    {row.conversion}%
                  </span>
                </td>
                <td className="py-2.5 px-3 tab-num">{row.demos.toLocaleString("en-US")}</td>
                <td className="py-2.5 px-3 tab-num">{row.efficiency}%</td>
              </tr>
            ))}
          </tbody>
          {filteredData.length > 0 ? (
            <tfoot>
              <tr
                className="font-semibold"
                style={{
                  background: "var(--spark-surface-2)",
                  borderTop: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                <td className="py-2.5 px-3">Total ({filteredData.length} markets)</td>
                <td className="py-2.5 px-3 tab-num">{totals.consumers.toLocaleString("en-US")}</td>
                <td className="py-2.5 px-3 tab-num">{totals.purchases.toLocaleString("en-US")}</td>
                <td className="py-2.5 px-3 tab-num">{totals.conversion}%</td>
                <td className="py-2.5 px-3 tab-num">{totals.demos.toLocaleString("en-US")}</td>
                <td className="py-2.5 px-3 tab-num">{totals.avgEff}% avg</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </div>
  );
}
