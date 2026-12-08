import type { CSSProperties } from "react";
import { useFieldLocale, type FieldLang } from "./fieldLocale";

export default function FieldLangToggle({
  dark = false,
  style,
}: {
  dark?: boolean;
  style?: CSSProperties;
}) {
  const [lang, setLang] = useFieldLocale();
  const border = dark
    ? "1px solid rgba(255, 255, 255, 0.22)"
    : "1px solid rgba(28, 25, 23, 0.16)";
  const activeBg = dark ? "#ffffff" : "#1c1917";
  const activeColor = dark ? "#0a0b0d" : "#ffffff";
  const inactiveColor = dark ? "rgba(255, 255, 255, 0.78)" : "#57534e";

  return (
    <div
      data-testid="field-lang-toggle"
      role="group"
      aria-label="Language"
      style={{
        display: "inline-flex",
        alignItems: "center",
        borderRadius: 999,
        padding: 2,
        border,
        background: dark ? "rgba(255, 255, 255, 0.08)" : "#ffffff",
        ...style,
      }}
    >
      {(["en", "es"] as readonly FieldLang[]).map((opt) => {
        const on = lang === opt;
        return (
          <button
            key={opt}
            type="button"
            aria-pressed={on}
            onClick={() => setLang(opt)}
            style={{
              padding: "3px 9px",
              borderRadius: 999,
              border: "none",
              background: on ? activeBg : "transparent",
              color: on ? activeColor : inactiveColor,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.06em",
              cursor: "pointer",
            }}
          >
            {opt.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}
