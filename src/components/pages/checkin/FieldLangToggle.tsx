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
    : "1px solid rgba(23, 26, 28, 0.16)";
  const activeBg = dark ? "#ffffff" : "#171a1c";
  const activeColor = dark ? "#111415" : "#ffffff";
  const inactiveColor = dark ? "rgba(255, 255, 255, 0.78)" : "#5b6469";

  return (
    <div
      data-testid="field-lang-toggle"
      role="group"
      aria-label="Language"
      style={{
        display: "inline-flex",
        alignItems: "center",
        borderRadius: "var(--spark-radius-control)",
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
              minWidth: 44,
              minHeight: 44,
              padding: "3px 9px",
              borderRadius: "var(--spark-radius-control)",
              border: "none",
              background: on ? activeBg : "transparent",
              color: on ? activeColor : inactiveColor,
              fontSize: 12,
              fontWeight: 700,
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
