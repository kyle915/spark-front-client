import { useLayoutEffect, useState } from "react";
import { readAppearance, setAppearance } from "@/theme/appearance";

const SPARK_THEME = "spark-v2";

const getIsDark = () => {
  if (typeof window === "undefined") return false;
  const root = document.documentElement;
  if (root.getAttribute("data-spark-mode") === "light") return false;
  const dataTheme = root.getAttribute("data-theme");
  if (dataTheme === "light") return false;
  if (dataTheme === "dark") return true;
  if (dataTheme === SPARK_THEME) {
    return readAppearance() === "dark";
  }

  return readAppearance() === "dark";
};

export function useThemeMode() {
  const [isDark, setIsDark] = useState(getIsDark);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const current = root.getAttribute("data-theme");
    if (!current || current === "fantajia" || current === "bijinesu") {
      root.setAttribute("data-theme", SPARK_THEME);
    }

    const observer = new MutationObserver(() => {
      setIsDark(getIsDark());
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-spark-mode"],
    });

    return () => observer.disconnect();
  }, []);

  const toggleTheme = () => {
    const nextIsDark = !isDark;
    document.documentElement.setAttribute("data-theme", SPARK_THEME);
    try {
      localStorage.setItem("@theme", SPARK_THEME);
    } catch {
      /* ignore */
    }
    setAppearance(nextIsDark ? "dark" : "light");
    setIsDark(nextIsDark);
  };

  return [isDark, toggleTheme] as const;
}
