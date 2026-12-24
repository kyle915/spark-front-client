import type { CSSProperties } from "react";
import {
  sanitizeSpendAmountInput,
  spendAmountError,
  spendAmountSuggestions,
} from "./spendAmount";

/**
 * Dollar input shared by walk-up recap fields and ops recap editors.
 * The $ is a prefix only — the value callback receives digits and at
 * most one decimal (normalizing comma decimals from non-US keyboards).
 */
export function SpendAmountInput({
  value,
  onChange,
  inputClassName,
  inputStyle,
  ariaLabel,
  hint = true,
}: {
  value: string;
  onChange: (next: string) => void;
  inputClassName?: string;
  inputStyle?: CSSProperties;
  ariaLabel?: string;
  /** Walk-up shows the example under the field. Tight ops rows can hide it. */
  hint?: boolean;
}) {
  const shown = sanitizeSpendAmountInput(value);
  const err = spendAmountError(shown);
  const suggestions = err ? spendAmountSuggestions(shown) : null;
  const marginTop = inputStyle?.marginTop;
  const fixBtnStyle: CSSProperties = {
    minHeight: 32,
    padding: "4px 10px",
    borderRadius: "var(--spark-radius-control)",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
    background: "var(--spark-surface-2, #f2f4f4)",
    border: "1px solid var(--spark-border, #d5d9da)",
    color: "var(--spark-text, #171a1c)",
  };
  return (
    <div>
      <div style={{ position: "relative", marginTop }}>
        <span
          aria-hidden
          style={{
            position: "absolute",
            left: 12,
            top: "50%",
            transform: "translateY(-50%)",
            pointerEvents: "none",
            opacity: 0.55,
            fontWeight: 600,
          }}
        >
          $
        </span>
        <input
          className={inputClassName}
          style={{
            ...inputStyle,
            marginTop: 0,
            paddingLeft: 26,
          }}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          aria-label={ariaLabel}
          value={shown}
          onChange={(e) => onChange(sanitizeSpendAmountInput(e.target.value))}
        />
      </div>
      {err ? (
        <div style={{ marginTop: 6 }}>
          <p style={{ color: "#EF5A2A", fontSize: 12, margin: 0 }}>{err}</p>
          {suggestions ? (
            <div
              data-testid="spend-amount-quick-fixes"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 6,
                marginTop: 6,
              }}
            >
              <button
                type="button"
                onClick={() => onChange(suggestions.cents)}
                style={fixBtnStyle}
              >
                Use ${suggestions.cents}
              </button>
              <button
                type="button"
                onClick={() => onChange(suggestions.whole)}
                style={fixBtnStyle}
              >
                Use ${suggestions.whole}
              </button>
            </div>
          ) : null}
        </div>
      ) : hint ? (
        <p style={{ fontSize: 12, opacity: 0.55, margin: "6px 0 0" }}>
          Whole dollars or cents, like 38 or 24.89
        </p>
      ) : null}
    </div>
  );
}
