import { useSyncExternalStore } from "react";

/**
 * Light / dark appearance for the signed-in app. Light is the default; a
 * person's own choice (account menu → Appearance) is remembered per browser.
 *
 * Light is a MODIFIER on top of the spark-v2 theme (`data-spark-mode="light"`
 * on <html>) rather than a second daisyUI theme, so nothing else that sets
 * `data-theme` has to know about it. The small script in index.html puts the
 * attribute on before the first paint, so the signed-in app never fades in
 * from dark. After that it is only present while the authenticated shell is
 * mounted — public pages and the ambassador check-in keep their own styling
 * (see `endFirstPaintAppearance`).
 */
export type Appearance = "dark" | "light";

const KEY = "@spark.appearance";
export const APPEARANCE_ATTR = "data-spark-mode";
const EVENT = "spark:appearance";

/** Light unless this browser explicitly chose dark. */
export const DEFAULT_APPEARANCE: Appearance = "light";

export const readAppearance = (): Appearance => {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "dark" || saved === "light" ? saved : DEFAULT_APPEARANCE;
  } catch {
    return DEFAULT_APPEARANCE;
  }
};

export const applyAppearance = (mode: Appearance): void => {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (root.getAttribute("data-theme") !== "spark-v2") {
    root.setAttribute("data-theme", "spark-v2");
  }
  if (mode === "light") {
    root.setAttribute(APPEARANCE_ATTR, "light");
    root.setAttribute("color-scheme", "light");
  } else {
    root.removeAttribute(APPEARANCE_ATTR);
    root.setAttribute("color-scheme", "dark");
  }
};

let shells = 0;

/**
 * The signed-in shell is on screen: apply this browser's appearance until the
 * returned function is called.
 *
 * Counted, because two shells overlap for a moment at sign-in and when
 * switching between the admin and client views. The outgoing shell used to
 * reset the page to dark after the incoming one had already applied light,
 * leaving a dark page with "Light" selected until the setting was toggled.
 */
export const holdAppearance = (): (() => void) => {
  shells += 1;
  applyAppearance(readAppearance());
  let released = false;
  return () => {
    if (released) return;
    released = true;
    shells -= 1;
    if (shells <= 0) {
      shells = 0;
      applyAppearance("dark");
    } else {
      applyAppearance(readAppearance());
    }
  };
};

/**
 * A page outside the signed-in app has arrived: take off the light that
 * index.html painted the first frame in, unless something on screen holds it.
 */
export const endFirstPaintAppearance = (): void => {
  if (shells > 0 || typeof document === "undefined") return;
  document.documentElement.removeAttribute(APPEARANCE_ATTR);
};

export const setAppearance = (mode: Appearance): void => {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    /* private mode: applies for this visit only */
  }
  applyAppearance(mode);
  window.dispatchEvent(new Event(EVENT));
};

export const onAppearanceChange = (fn: () => void): (() => void) => {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (!e.key || e.key === KEY) fn();
  };
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", onStorage);
  };
};

/**
 * Reactive hook returning the current `"light" | "dark"` appearance so
 * topbar controls, Chart.js canvases, and SVG geo heatmaps repaint in place
 * without reloading the browser tab.
 */
export const useAppearance = (): Appearance =>
  useSyncExternalStore(onAppearanceChange, readAppearance, () => DEFAULT_APPEARANCE);

export const isLightMode = (): boolean =>
  typeof document !== "undefined" &&
  document.documentElement.getAttribute(APPEARANCE_ATTR) === "light";
