import React, { useState } from "react";
import { AlertTriangle, Check, Copy } from "lucide-react";
import {
  buildBatchLowStockBrokerNote,
  buildSingleShiftBrokerNote,
  formatShiftCountdown,
  type LowStockShiftItem,
} from "./lowStockGuardrail";

export const LowStockGuardrailBanner: React.FC<{
  alerts: ReadonlyArray<LowStockShiftItem>;
}> = ({ alerts }) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!alerts || alerts.length === 0) return null;

  const copyNote = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      /* ignore clipboard denial */
    }
  };

  return (
    <section
      aria-label="72-hour pre-shift low-stock guardrail"
      className="rounded-2xl p-4 space-y-3"
      style={{
        background: "rgba(217, 119, 6, 0.09)",
        border: "1px solid rgba(217, 119, 6, 0.34)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="inline-flex items-center justify-center w-7 h-7 rounded-lg shrink-0"
            style={{
              background: "rgba(217, 119, 6, 0.16)",
              color: "#b45309",
            }}
            aria-hidden
          >
            <AlertTriangle size={14} strokeWidth={2} />
          </span>
          <div className="min-w-0">
            <h3
              className="text-sm font-semibold m-0"
              style={{ color: "var(--spark-text)" }}
            >
              Confirm distributor drop before shift ·{" "}
              <span className="tab-num">{alerts.length}</span> upcoming{" "}
              {alerts.length === 1 ? "demo" : "demos"} (next 72h)
            </h3>
            <p
              className="text-xs m-0"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Most recent shelf audit or field recap at{" "}
              {alerts.length === 1 ? "this door" : "these doors"} flagged low
              stock or out-of-stock.
            </p>
          </div>
        </div>

        {alerts.length > 1 ? (
          <button
            type="button"
            onClick={() =>
              void copyNote("all", buildBatchLowStockBrokerNote(alerts))
            }
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition hover:opacity-90"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            {copiedKey === "all" ? <Check size={12} /> : <Copy size={12} />}
            <span>
              {copiedKey === "all"
                ? "Copied all notes"
                : "Copy all broker notes"}
            </span>
          </button>
        ) : null}
      </div>

      <ul className="space-y-2 list-none p-0 m-0">
        {alerts.slice(0, 5).map((item) => {
          const place = [item.city, item.state].filter(Boolean).join(", ");
          const countdown = formatShiftCountdown(item.hoursUntilStart);
          const isCopied = copiedKey === item.eventUuid;
          return (
            <li
              key={item.eventUuid}
              className="rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="text-xs font-semibold"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {item.store}
                  </span>
                  {place ? (
                    <span
                      className="text-xs"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      · {place}
                    </span>
                  ) : null}
                  <span
                    className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold tab-num"
                    style={{
                      background: "rgba(217, 119, 6, 0.14)",
                      color: "#b45309",
                    }}
                  >
                    {countdown}
                    {item.localDate ? ` · ${item.localDate}` : ""}
                  </span>
                  {item.distributorName ? (
                    <span
                      className="text-[11px]"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      ({item.distributorName})
                    </span>
                  ) : null}
                </div>
                <p
                  className="text-xs m-0 leading-snug"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  {item.riskDetail}
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  void copyNote(
                    item.eventUuid,
                    buildSingleShiftBrokerNote(item),
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11.5px] font-semibold cursor-pointer shrink-0 transition hover:opacity-90"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                {isCopied ? <Check size={12} /> : <Copy size={12} />}
                <span>{isCopied ? "Copied" : "Copy broker note"}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default LowStockGuardrailBanner;
