import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Template } from "./checkinTypes";
import {
  card,
  h2,
  helperText,
  inkOnAccent,
  input,
  label,
  safeButtonAccent,
  secondaryBtn,
} from "./checkinStyles";
import type { StorageLike } from "./offlineClock";
import {
  hasLiveCounterActivity,
  hasSavedLiveCounterActivity,
  liveCounterTotals,
  readLiveShiftCounter,
  resolveActiveCounterSkus,
  writeLiveShiftCounter,
  type LiveShiftCounterState,
  type LiveShiftQuote,
} from "./liveShiftCounter";
import { getSpeechRecognition } from "./voiceDraft";
import { tf, useFieldLocale } from "./fieldLocale";
import { useWakeLock } from "./useWakeLock";

export interface LiveShiftCounterCardProps {
  code: string;
  token: string;
  template?: Template | null;
  accent: string;
  storage?: StorageLike;
  onActivityChange?: (hasActivity: boolean) => void;
}

const stepperBtnBase: CSSProperties = {
  width: 44,
  height: 44,
  minWidth: 44,
  minHeight: 44,
  borderRadius: "var(--spark-radius-control)",
  border: "1px solid rgba(23, 26, 28, 0.16)",
  background: "#f2f4f4",
  color: "#171a1c",
  fontSize: 20,
  fontWeight: 700,
  lineHeight: 1,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 0,
  touchAction: "manipulation",
  userSelect: "none",
};

const countDisplayStyle: CSSProperties = {
  minWidth: 34,
  textAlign: "center",
  fontSize: 16,
  fontWeight: 700,
  fontVariantNumeric: "tabular-nums",
  color: "#171a1c",
};

function formatQuoteTime(savedAt: number): string {
  if (!savedAt) return "";
  const d = new Date(savedAt);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export default function LiveShiftCounterCard({
  code,
  token,
  template,
  accent,
  storage,
  onActivityChange,
}: LiveShiftCounterCardProps) {
  const [lang] = useFieldLocale();
  const wakeLock = useWakeLock();
  const skus = useMemo(() => resolveActiveCounterSkus(template), [template]);
  const [state, setState] = useState<LiveShiftCounterState>(() =>
    readLiveShiftCounter(code, token, storage),
  );
  const [collapsed, setCollapsed] = useState(
    () => skus.length > 4 && !hasSavedLiveCounterActivity(code, token, storage),
  );
  const [skuFilter, setSkuFilter] = useState("");
  const [quoteDraft, setQuoteDraft] = useState("");
  const [dictating, setDictating] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const accentBg = safeButtonAccent(accent);
  const accentInk = inkOnAccent(accentBg);

  useEffect(() => {
    const loaded = readLiveShiftCounter(code, token, storage);
    setState(loaded);
    onActivityChange?.(hasLiveCounterActivity(loaded));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, token, storage]);

  useEffect(
    () => () => {
      recognitionRef.current?.stop();
    },
    [],
  );

  const commit = (
    updater: (prev: LiveShiftCounterState) => Omit<LiveShiftCounterState, "v" | "updatedAt">,
  ) => {
    setState((prev) => {
      const next = writeLiveShiftCounter(
        code,
        token,
        {
          ...(prev.lastSynced ? { lastSynced: prev.lastSynced } : {}),
          ...updater(prev),
        },
        storage,
      );
      onActivityChange?.(hasLiveCounterActivity(next));
      return next;
    });
  };

  const totals = useMemo(() => liveCounterTotals(state), [state]);

  const filteredSkus = useMemo(() => {
    const q = skuFilter.trim().toLowerCase();
    const list = q
      ? skus.filter(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            (s.category ?? "").toLowerCase().includes(q),
        )
      : skus;
    if (q) return list;
    // Pin SKUs with active taps to the top when there are many catalog items.
    if (list.length <= 8) return list;
    return [...list].sort((a, b) => {
      const aActive =
        (state.skus[a.id]?.samples ?? 0) + (state.skus[a.id]?.sold ?? 0) > 0
          ? 1
          : 0;
      const bActive =
        (state.skus[b.id]?.samples ?? 0) + (state.skus[b.id]?.sold ?? 0) > 0
          ? 1
          : 0;
      return bActive - aActive;
    });
  }, [skus, skuFilter, state.skus]);

  const bumpSku = (skuId: string, field: "samples" | "sold", delta: number) => {
    if (delta > 0 && wakeLock.supported && !wakeLock.enabled) {
      wakeLock.enable();
    }
    commit((prev) => {
      const cur = prev.skus[skuId] ?? { samples: 0, sold: 0 };
      const nextVal = Math.max(0, Math.min(99999, cur[field] + delta));
      const nextSkus = {
        ...prev.skus,
        [skuId]: {
          ...cur,
          [field]: nextVal,
        },
      };
      return {
        consumersSampled: prev.consumersSampled,
        skus: nextSkus,
        quotes: prev.quotes,
      };
    });
  };

  const setConsumersSampled = (nextCount: number) => {
    const clamped = Math.max(0, Math.min(99999, Math.round(nextCount) || 0));
    commit((prev) => ({
      consumersSampled: clamped,
      skus: prev.skus,
      quotes: prev.quotes,
    }));
  };

  const addQuote = (rawText?: string) => {
    const text = (rawText ?? quoteDraft).trim();
    if (!text) return;
    const entry: LiveShiftQuote = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text,
      savedAt: Date.now(),
    };
    commit((prev) => ({
      consumersSampled: prev.consumersSampled,
      skus: prev.skus,
      quotes: [...prev.quotes, entry],
    }));
    if (rawText === undefined) {
      setQuoteDraft("");
    }
  };

  const removeQuote = (quoteId: string) => {
    commit((prev) => ({
      consumersSampled: prev.consumersSampled,
      skus: prev.skus,
      quotes: prev.quotes.filter((q) => q.id !== quoteId),
    }));
  };

  const speechCtor = useMemo(() => getSpeechRecognition(), []);

  const toggleDictation = () => {
    if (!speechCtor) return;
    if (dictating) {
      recognitionRef.current?.stop();
      setDictating(false);
      return;
    }
    try {
      const rec = new speechCtor();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = lang === "es" ? "es-US" : "en-US";
      rec.onresult = (ev) => {
        const chunks: string[] = [];
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const item = ev.results[i];
          if (item?.[0]?.transcript) chunks.push(item[0].transcript);
        }
        const spoken = chunks.join(" ").trim();
        if (spoken) {
          setQuoteDraft((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
        }
      };
      rec.onerror = () => setDictating(false);
      rec.onend = () => setDictating(false);
      recognitionRef.current = rec;
      setDictating(true);
      rec.start();
    } catch {
      setDictating(false);
    }
  };

  const summaryParts: string[] = [];
  if (totals.totalSamples > 0) summaryParts.push(`${totals.totalSamples} sampled`);
  if (totals.totalSold > 0) summaryParts.push(`${totals.totalSold} sold`);
  if (totals.consumersSampled > 0) {
    summaryParts.push(
      `${totals.consumersSampled} consumer${totals.consumersSampled === 1 ? "" : "s"}`,
    );
  }
  if (totals.quoteCount > 0) {
    summaryParts.push(
      `${totals.quoteCount} quote${totals.quoteCount === 1 ? "" : "s"}`,
    );
  }

  return (
    <section
      style={card}
      aria-label="Live shift counter and quote scratchpad"
      data-testid="live-shift-counter-card"
    >
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                color: "#434a4e",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              Live shift tally
            </span>
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                padding: "2px 8px",
                borderRadius: "var(--spark-radius-control)",
                background: "rgba(23, 26, 28, 0.06)",
                color: "#434a4e",
              }}
            >
              Saved offline
            </span>
            {wakeLock.supported ? (
              <button
                type="button"
                data-testid="wake-lock-toggle"
                aria-pressed={wakeLock.enabled}
                onClick={wakeLock.toggle}
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  minHeight: 44,
                  padding: "4px 12px",
                  borderRadius: "var(--spark-radius-control)",
                  border: wakeLock.enabled
                    ? "1px solid #166534"
                    : "1px solid rgba(23, 26, 28, 0.16)",
                  background: wakeLock.enabled ? "#dcfce7" : "#ffffff",
                  color: wakeLock.enabled ? "#14532d" : "#434a4e",
                  cursor: "pointer",
                }}
              >
                {wakeLock.enabled
                  ? tf(lang, "Screen awake")
                  : tf(lang, "Keep screen awake")}
              </button>
            ) : null}
          </div>
          <h2 style={{ ...h2, marginTop: 4 }}>Tap counts & quotes as you go</h2>
          {summaryParts.length > 0 ? (
            <p
              style={{
                margin: "4px 0 0",
                fontSize: 13,
                fontWeight: 600,
                color: "#171a1c",
                fontVariantNumeric: "tabular-nums",
              }}
              data-testid="live-counter-summary"
            >
              {summaryParts.join(" · ")}
            </p>
          ) : (
            <p style={{ ...helperText, margin: "4px 0 0" }}>
              Count samples, sales, and verbatim quotes at the table — pre-fills your recap when you finish.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          style={{
            border: "1px solid rgba(23, 26, 28, 0.14)",
            background: "#f2f4f4",
            color: "#171a1c",
            borderRadius: "var(--spark-radius-control)",
            padding: "8px 14px",
            minWidth: 44,
            minHeight: 44,
            fontSize: 13,
            fontWeight: 600,
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
          {collapsed ? "Expand" : "Hide"}
        </button>
      </div>

      {!collapsed ? (
        <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Total Consumers Sampled — kept strictly distinct from total SKU samples */}
          <div
            style={{
              padding: "12px 14px",
              borderRadius: "var(--spark-radius-control)",
              border: "1px solid rgba(23, 26, 28, 0.1)",
              background: "#f2f4f4",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div style={{ flex: "1 1 160px", minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#171a1c" }}>
                Total consumers sampled
              </div>
              <div style={{ fontSize: 12, color: "#434a4e", marginTop: 2 }}>
                Distinct people who tasted today
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                aria-label="Decrease total consumers sampled"
                disabled={state.consumersSampled <= 0}
                onClick={() => setConsumersSampled(state.consumersSampled - 1)}
                style={{
                  ...stepperBtnBase,
                  background: "#fff",
                  opacity: state.consumersSampled <= 0 ? 0.4 : 1,
                }}
              >
                −
              </button>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                aria-label="Total consumers sampled"
                value={state.consumersSampled === 0 ? "0" : String(state.consumersSampled)}
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^\d]/g, "");
                  setConsumersSampled(raw ? Number(raw) : 0);
                }}
                style={{
                  width: 64,
                  height: 44,
                  textAlign: "center",
                  fontSize: 17,
                  fontWeight: 700,
                  fontVariantNumeric: "tabular-nums",
                  borderRadius: "var(--spark-radius-control)",
                  border: "1px solid rgba(23, 26, 28, 0.16)",
                  background: "#fff",
                  color: "#171a1c",
                  padding: "0 6px",
                }}
              />
              <button
                type="button"
                aria-label="Increase total consumers sampled"
                onClick={() => setConsumersSampled(state.consumersSampled + 1)}
                style={{
                  ...stepperBtnBase,
                  background: accentBg,
                  borderColor: "rgba(10, 13, 9, 0.14)",
                  color: accentInk,
                }}
              >
                +
              </button>
            </div>
          </div>

          {/* Per-SKU Samples / Sold tappers */}
          {skus.length > 0 ? (
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  justifyContent: "space-between",
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <span style={{ fontSize: 13, fontWeight: 700, color: "#171a1c" }}>
                  Active SKUs ({skus.length})
                </span>
                <span
                  style={{
                    fontSize: 12,
                    color: "#434a4e",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  Samples: <strong>{totals.totalSamples}</strong> · Sold:{" "}
                  <strong>{totals.totalSold}</strong>
                </span>
              </div>

              {skus.length > 8 ? (
                <>
                <label htmlFor="checkin-sku-filter" style={{ ...label, display: "block", marginBottom: 4 }}>
                  Filter SKUs
                </label>
                <input
                  id="checkin-sku-filter"
                  type="search"
                  value={skuFilter}
                  onChange={(e) => setSkuFilter(e.target.value)}
                  placeholder="Filter SKUs…"
                  aria-label="Filter SKUs"
                  style={{ ...input, marginTop: 0, marginBottom: 10, minHeight: 44, padding: "9px 12px", fontSize: 14 }}
                />
                </>
              ) : null}

              <div
                data-testid="live-sku-list"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                {filteredSkus.map((sku) => {
                  const counts = state.skus[sku.id] ?? { samples: 0, sold: 0 };
                  const active = counts.samples > 0 || counts.sold > 0;
                  return (
                    <div
                      key={sku.id}
                      data-testid={`live-sku-row-${sku.id}`}
                      style={{
                        padding: "10px 12px",
                        borderRadius: "var(--spark-radius-control)",
                        border: active
                          ? "1px solid rgba(23, 26, 28, 0.24)"
                          : "1px solid rgba(23, 26, 28, 0.09)",
                        background: active ? "#fff" : "#ffffff",
                      }}
                    >
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 700,
                          color: "#171a1c",
                          lineHeight: 1.3,
                          marginBottom: 8,
                        }}
                      >
                        {sku.name}
                        {sku.category ? (
                          <span
                            style={{
                              fontWeight: 500,
                              fontSize: 12,
                              color: "#5b6469",
                              marginLeft: 6,
                            }}
                          >
                            · {sku.category}
                          </span>
                        ) : null}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                        }}
                      >
                        {/* Samples stepper — full-width row */}
                        <div
                          data-testid={`sku-samples-row-${sku.id}`}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                            padding: "6px 10px",
                            borderRadius: "var(--spark-radius-control)",
                            background: "#f2f4f4",
                          }}
                        >
                          <span
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: "#434a4e",
                            }}
                          >
                            Samples
                          </span>
                          <div
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <button
                              type="button"
                              aria-label={`Decrease samples for ${sku.name}`}
                              disabled={counts.samples <= 0}
                              onClick={() => bumpSku(sku.id, "samples", -1)}
                              style={{
                                ...stepperBtnBase,
                                minWidth: 44,
                                minHeight: 44,
                                background: "#fff",
                                opacity: counts.samples <= 0 ? 0.38 : 1,
                              }}
                            >
                              −
                            </button>
                            <span
                              style={{ ...countDisplayStyle, minWidth: 32 }}
                              data-testid={`sku-samples-${sku.id}`}
                            >
                              {counts.samples}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase samples for ${sku.name}`}
                              onClick={() => bumpSku(sku.id, "samples", 1)}
                              style={{
                                ...stepperBtnBase,
                                minWidth: 44,
                                minHeight: 44,
                                background: accentBg,
                                borderColor: "rgba(10, 13, 9, 0.14)",
                                color: accentInk,
                              }}
                            >
                              +
                            </button>
                          </div>
                        </div>

                        {/* Sold stepper — full-width row */}
                        <div
                          data-testid={`sku-sold-row-${sku.id}`}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                            padding: "6px 10px",
                            borderRadius: "var(--spark-radius-control)",
                            background: "#f2f4f4",
                          }}
                        >
                          <span
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: "#434a4e",
                            }}
                          >
                            Sold
                          </span>
                          <div
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <button
                              type="button"
                              aria-label={`Decrease sold for ${sku.name}`}
                              disabled={counts.sold <= 0}
                              onClick={() => bumpSku(sku.id, "sold", -1)}
                              style={{
                                ...stepperBtnBase,
                                minWidth: 44,
                                minHeight: 44,
                                background: "#fff",
                                opacity: counts.sold <= 0 ? 0.38 : 1,
                              }}
                            >
                              −
                            </button>
                            <span
                              style={{ ...countDisplayStyle, minWidth: 32 }}
                              data-testid={`sku-sold-${sku.id}`}
                            >
                              {counts.sold}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase sold for ${sku.name}`}
                              onClick={() => bumpSku(sku.id, "sold", 1)}
                              style={{
                                ...stepperBtnBase,
                                minWidth: 44,
                                minHeight: 44,
                                background: "#fff",
                              }}
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* 1-Tap Verbatim Consumer Quote Scratchpad */}
          <div
            style={{
              paddingTop: 12,
              borderTop: "1px solid rgba(23, 26, 28, 0.08)",
            }}
          >
            <label
              htmlFor={`quote-scratchpad-${code}`}
              style={{
                display: "block",
                fontSize: 13,
                fontWeight: 700,
                color: "#171a1c",
              }}
            >
              Consumer quote scratchpad
            </label>
            <p style={{ ...helperText, fontSize: 12, margin: "2px 0 8px" }}>
              Jot down verbatim shopper reactions right when you hear them.
            </p>

            <div style={{ display: "flex", gap: 8, alignItems: "stretch" }}>
              <input
                id={`quote-scratchpad-${code}`}
                type="text"
                value={quoteDraft}
                onChange={(e) => setQuoteDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && quoteDraft.trim()) {
                    e.preventDefault();
                    addQuote();
                  }
                }}
                placeholder='e.g. "Way crisper than I expected — grabbing a 4-pack!"'
                style={{
                  ...input,
                  marginTop: 0,
                  flex: 1,
                  minHeight: 46,
                  fontSize: 15,
                }}
              />
              {speechCtor ? (
                <button
                  type="button"
                  onClick={toggleDictation}
                  aria-label={dictating ? "Stop voice dictation" : "Dictate quote"}
                  style={{
                    ...secondaryBtn,
                    flex: "0 0 auto",
                    minHeight: 46,
                    padding: "0 12px",
                    fontSize: 13,
                    background: dictating ? "#fef3c7" : "#f2f4f4",
                  }}
                >
                  {dictating ? "Stop" : "Mic"}
                </button>
              ) : null}
              <button
                type="button"
                disabled={!quoteDraft.trim()}
                onClick={() => addQuote()}
                style={{
                  flex: "0 0 auto",
                  minHeight: 46,
                  padding: "0 14px",
                  borderRadius: "var(--spark-radius-control)",
                  border: "none",
                  background: quoteDraft.trim() ? accentBg : "rgba(23, 26, 28, 0.1)",
                  color: quoteDraft.trim() ? accentInk : "#5b6469",
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: quoteDraft.trim() ? "pointer" : "default",
                }}
              >
                + Save
              </button>
            </div>

            {state.quotes.length > 0 ? (
              <ul
                style={{
                  listStyle: "none",
                  padding: 0,
                  margin: "10px 0 0",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                {state.quotes.map((q) => {
                  const stamped = formatQuoteTime(q.savedAt);
                  return (
                    <li
                      key={q.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        padding: "8px 10px",
                        borderRadius: "var(--spark-radius-control)",
                        background: "#f2f4f4",
                        border: "1px solid rgba(23, 26, 28, 0.08)",
                        fontSize: 13,
                        color: "#171a1c",
                      }}
                    >
                      <span style={{ flex: 1, minWidth: 0, lineHeight: 1.4 }}>
                        “{q.text}”
                        {stamped ? (
                          <span style={{ color: "#5b6469", fontSize: 12, marginLeft: 6 }}>
                            {stamped}
                          </span>
                        ) : null}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove quote ${q.text}`}
                        onClick={() => removeQuote(q.id)}
                        style={{
                          border: "none",
                          background: "transparent",
                          color: "#5b6469",
                          fontSize: 18,
                          fontWeight: 700,
                          width: 44,
                          height: 44,
                          minWidth: 44,
                          minHeight: 44,
                          borderRadius: "var(--spark-radius-control)",
                          cursor: "pointer",
                          flexShrink: 0,
                        }}
                      >
                        ×
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>

          <p style={{ ...helperText, fontSize: 12, margin: 0 }}>
            Auto-fills your recap when you file or check out — everything stays editable before submitting.
          </p>
        </div>
      ) : null}
    </section>
  );
}
