import { useState, useRef, useEffect } from "react";
import type { TenantThemeVariableKey } from "@utils/tenantThemeConfig";
import { TENANT_THEME_LABELS } from "@utils/tenantThemeConfig";

const QUICK_SWATCHES = [
  "#0A0B0D",
  "#141416",
  "#F2F3EE",
  "#C5F546",
  "#EF5A2A",
  "#2563EB",
  "#16A34A",
  "#D97706",
  "#DC2626",
  "#7C3AED",
] as const;

function cssToHex(value: string, fallback = "#000000"): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  if (typeof document === "undefined") return fallback;

  const el = document.createElement("div");
  el.style.background = trimmed;
  el.style.position = "absolute";
  el.style.left = "-9999px";
  document.body.appendChild(el);

  const computed = getComputedStyle(el).backgroundColor;
  document.body.removeChild(el);

  const match = computed.match(/\d+/g);
  if (!match || match.length < 3) return fallback;

  const [r, g, b] = match.map(Number);

  return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

type Props = {
  variableKey: TenantThemeVariableKey;
  value: string;
  defaultValue: string;
  onChange: (key: TenantThemeVariableKey, value: string) => void;
  onReset: (key: TenantThemeVariableKey) => void;
};

export function ThemeVariableRow({
  variableKey,
  value,
  defaultValue,
  onChange,
  onReset,
}: Props) {
  const [open, setOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const isDirty = value.trim() !== defaultValue.trim();

  // Real CSS color (supports OKLCH / HSL / RGB / HEX)
  const cssColor = value?.trim() || defaultValue;

  // Normalized 6-digit hex for the native <input type="color">
  const hexColor = cssToHex(cssColor);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleReset = () => {
    onReset(variableKey);
    setOpen(false);
  };

  return (
    <div className="rounded-xl border border-base-300 bg-base-100 p-4 space-y-3">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-semibold text-base-content">
            {TENANT_THEME_LABELS[variableKey]}
          </div>
          <div className="text-xs opacity-70">{variableKey}</div>
        </div>

        <button
          type="button"
          className="btn btn-sm btn-ghost border border-base-300"
          onClick={handleReset}
          disabled={!isDirty}
        >
          Reset
        </button>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-3">
        {/* Color swatch button */}
        <button
          type="button"
          className="w-10 h-10 shrink-0 rounded-lg border border-base-300 cursor-pointer"
          style={{ background: cssColor }}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={`Choose color for ${TENANT_THEME_LABELS[variableKey]}`}
          title="Open color picker"
        />

        {/* Text input */}
        <input
          className="input input-bordered w-full font-mono text-sm"
          value={value}
          onChange={(e) => onChange(variableKey, e.target.value)}
          placeholder={defaultValue}
        />
      </div>

      {/* Lightweight native color + hex popover */}
      {open && (
        <div
          ref={popoverRef}
          className="relative z-50 mt-2 rounded-xl border border-base-300 bg-base-200 p-3 space-y-3 shadow-lg max-w-xs"
        >
          <div className="flex items-center gap-3">
            <label className="relative inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="color"
                value={hexColor}
                onChange={(e) => onChange(variableKey, e.target.value)}
                aria-label={`Pick hex color for ${TENANT_THEME_LABELS[variableKey]}`}
                className="w-10 h-9 rounded-lg border border-base-300 bg-transparent cursor-pointer p-0.5"
              />
              <span className="font-mono text-xs opacity-80">{hexColor}</span>
            </label>
            <input
              type="text"
              value={hexColor}
              onChange={(e) => {
                const next = e.target.value.trim();
                onChange(variableKey, next);
              }}
              aria-label={`Hex value for ${TENANT_THEME_LABELS[variableKey]}`}
              className="input input-bordered input-sm flex-1 font-mono text-xs"
              placeholder="#000000"
            />
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick swatches">
            {QUICK_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                onClick={() => onChange(variableKey, swatch)}
                title={swatch}
                aria-label={`Set color to ${swatch}`}
                className="w-6 h-6 rounded-md border border-base-300 cursor-pointer transition-transform hover:scale-110"
                style={{ background: swatch }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="flex items-center justify-end gap-3 text-xs">
        <div className="opacity-70">
          Default:&nbsp;
          <code className="bg-base-200 px-2 py-1 rounded">{defaultValue}</code>
        </div>
      </div>
    </div>
  );
}
