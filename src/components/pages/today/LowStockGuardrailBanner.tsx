import React, { useMemo, useState } from "react";
import { Check, ChevronDown, Copy } from "lucide-react";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  buildBatchLowStockBrokerNote,
  buildSingleShiftBrokerNote,
  formatLowStockDoorLabel,
  formatShiftCountdown,
  formatShiftDayShort,
  summarizeLowStockSignal,
  type LowStockShiftItem,
} from "./lowStockGuardrail";

const DEFAULT_VISIBLE_ROWS = 4;

export const LowStockGuardrailBanner: React.FC<{
  alerts: ReadonlyArray<LowStockShiftItem>;
}> = ({ alerts }) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const hasMultipleBrands = useMemo(() => {
    const brands = new Set(
      alerts.map((a) => (a.brandName ?? "").trim()).filter(Boolean),
    );
    return brands.size > 1;
  }, [alerts]);

  if (!alerts || alerts.length === 0) return null;

  const shown = expanded ? alerts : alerts.slice(0, DEFAULT_VISIBLE_ROWS);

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
      data-testid="low-stock-guardrail-ledger"
      aria-label="72-hour pre-shift low-stock guardrail"
      className="spark-card overflow-hidden"
    >
      <div
        className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5"
        style={
          collapsed
            ? undefined
            : { borderBottom: "1px solid var(--spark-border)" }
        }
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
          <span
            className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
            style={{ background: "#d97706" }}
            aria-hidden="true"
          />
          <h3
            className="text-sm font-semibold m-0"
            style={{ color: "var(--spark-text)", letterSpacing: "-0.01em" }}
          >
            Confirm distributor drop before shift
          </h3>
          <span
            className="text-xs tab-num"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {alerts.length} upcoming {alerts.length === 1 ? "demo" : "demos"} · next 72h
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {alerts.length > 1 ? (
            <button
              type="button"
              aria-label="Copy all broker notes"
              onClick={() =>
                void copyNote("all", buildBatchLowStockBrokerNote(alerts))
              }
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer transition hover:opacity-85"
              style={{
                background: "transparent",
                border: "1px solid var(--spark-border)",
                color:
                  copiedKey === "all"
                    ? "var(--spark-ok-ink)"
                    : "var(--spark-text)",
              }}
            >
              {copiedKey === "all" ? (
                <Check size={12} strokeWidth={2} aria-hidden="true" />
              ) : (
                <Copy size={12} strokeWidth={1.85} aria-hidden="true" />
              )}
              <span>
                {copiedKey === "all"
                  ? `Copied ${alerts.length} notes`
                  : "Copy all notes"}
              </span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            aria-label={
              collapsed
                ? "Expand pre-shift stock checks"
                : "Collapse pre-shift stock checks"
            }
            className="inline-flex items-center justify-center w-7 h-7 rounded-lg cursor-pointer transition hover:opacity-85"
            style={{
              background: "transparent",
              border: "1px solid var(--spark-hairline, var(--spark-border))",
              color: "var(--spark-text-meta)",
            }}
          >
            <ChevronDown
              size={14}
              strokeWidth={1.9}
              className={`transition-transform duration-150 ${
                collapsed ? "" : "rotate-180"
              }`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {!collapsed ? (
        <>
          <ul className="list-none p-0 m-0">
            {shown.map((item, idx) => {
              const doorLabel = formatLowStockDoorLabel(item);
              const place = [item.city, item.state].filter(Boolean).join(", ");
              const countdown = formatShiftCountdown(item.hoursUntilStart);
              const dayShort = formatShiftDayShort(item.localDate);
              const signal = summarizeLowStockSignal(item);
              const isCopied = copiedKey === item.eventUuid;
              const isImminent =
                Number.isFinite(item.hoursUntilStart) &&
                item.hoursUntilStart <= 6;

              return (
                <li
                  key={item.eventUuid}
                  className="px-4 sm:px-5 py-2.5 grid grid-cols-1 md:grid-cols-[minmax(0,1.35fr)_148px_minmax(0,1.45fr)_auto] items-center gap-x-4 gap-y-1 transition-colors"
                  style={
                    idx > 0
                      ? {
                          borderTop:
                            "1px solid var(--spark-hairline, var(--spark-border))",
                        }
                      : undefined
                  }
                >
                  {/* Column 1: Normalized Door & Location */}
                  <div className="min-w-0 flex items-baseline gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        useStoreSheetStore.getState().openStoreSheet({
                          storeKey: item.storeKey || undefined,
                          storeName: doorLabel,
                          address: item.address,
                          state: item.state || undefined,
                          fallbackTitle: doorLabel,
                        })
                      }
                      className="text-[13px] font-semibold truncate text-left hover:underline cursor-pointer bg-transparent border-0 p-0"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {doorLabel}
                    </button>
                    {place ? (
                      <span
                        className="text-xs truncate"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {place}
                      </span>
                    ) : null}
                    {item.distributorName ? (
                      <span
                        className="text-[11px] truncate"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        · {item.distributorName}
                      </span>
                    ) : null}
                    {hasMultipleBrands && item.brandName ? (
                      <span
                        className="text-[11px] truncate"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        · {item.brandName}
                      </span>
                    ) : null}
                  </div>

                  {/* Column 2: Shift Window */}
                  <div className="text-xs tab-num whitespace-nowrap flex items-baseline gap-1.5">
                    <span
                      className="font-semibold"
                      style={{
                        color: isImminent
                          ? "var(--spark-flag-ink, #a8340f)"
                          : "var(--spark-text)",
                      }}
                    >
                      {countdown}
                    </span>
                    {dayShort ? (
                      <span style={{ color: "var(--spark-text-meta)" }}>
                        · {dayShort}
                      </span>
                    ) : null}
                  </div>

                  {/* Column 3: Structured Shelf Signal */}
                  <div className="min-w-0 flex items-center gap-2 flex-wrap text-xs">
                    <span
                      className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium shrink-0"
                      style={
                        signal.tone === "urgent"
                          ? {
                              background: "rgba(239, 90, 42, 0.1)",
                              color: "var(--spark-flag-ink, #a8340f)",
                              border: "1px solid rgba(239, 90, 42, 0.24)",
                            }
                          : {
                              background:
                                "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.04))",
                              color: "var(--spark-text-secondary)",
                              border:
                                "1px solid var(--spark-hairline, var(--spark-border))",
                            }
                      }
                    >
                      {signal.statusLabel}
                    </span>
                    <span
                      className="truncate tab-num"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      {signal.detailLabel}
                    </span>
                    {signal.auditLabel ? (
                      <span
                        className="tab-num shrink-0"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        · {signal.auditLabel}
                      </span>
                    ) : null}
                  </div>

                  {/* Column 4: Quiet Copy Action */}
                  <div className="flex md:justify-end">
                    <button
                      type="button"
                      aria-label={`Copy broker note for ${doorLabel}`}
                      onClick={() =>
                        void copyNote(
                          item.eventUuid,
                          buildSingleShiftBrokerNote(item),
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium cursor-pointer shrink-0 transition hover:opacity-85"
                      style={{
                        background: "transparent",
                        border:
                          "1px solid var(--spark-hairline, var(--spark-border))",
                        color: isCopied
                          ? "var(--spark-ok-ink)"
                          : "var(--spark-text-secondary)",
                      }}
                    >
                      {isCopied ? (
                        <Check size={11.5} strokeWidth={2} aria-hidden="true" />
                      ) : (
                        <Copy
                          size={11.5}
                          strokeWidth={1.85}
                          aria-hidden="true"
                        />
                      )}
                      <span>{isCopied ? "Copied" : "Copy note"}</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {alerts.length > DEFAULT_VISIBLE_ROWS ? (
            <div
              className="px-4 sm:px-5 py-2 flex items-center justify-between gap-2 text-xs"
              style={{
                borderTop:
                  "1px solid var(--spark-hairline, var(--spark-border))",
                background:
                  "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.02))",
              }}
            >
              <button
                type="button"
                data-testid="low-stock-toggle-all"
                onClick={() => setExpanded((v) => !v)}
                className="font-medium hover:underline cursor-pointer bg-transparent border-0 p-0"
                style={{ color: "var(--spark-text)" }}
              >
                {expanded
                  ? "Show fewer"
                  : `Show all ${alerts.length} upcoming demos`}
              </button>
              <span
                className="tab-num"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Showing {shown.length} of {alerts.length}
              </span>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
};

export default LowStockGuardrailBanner;
