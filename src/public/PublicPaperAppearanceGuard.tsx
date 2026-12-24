import { useEffect, type ReactNode } from "react";

/**
 * Forces archival light-paper appearance (`data-theme="spark-v2"`,
 * `data-spark-mode="light"`, `color-scheme: light`) on external public
 * leave-behind pages (Campaign Report, Shared Recap, Store Dossier, Program
 * Summary) even if the viewer previously chose Dark mode in the signed-in app.
 *
 * Restores the previous `<html>` attributes cleanly on unmount so navigating
 * back into the signed-in Spark console preserves the user's chosen appearance.
 */
export function PublicPaperAppearanceGuard({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const prevTheme = root.getAttribute("data-theme");
    const prevMode = root.getAttribute("data-spark-mode");
    const prevColorSchemeAttr = root.getAttribute("color-scheme");
    const prevColorSchemeStyle = root.style.colorScheme;

    root.setAttribute("data-theme", "spark-v2");
    root.setAttribute("data-spark-mode", "light");
    root.setAttribute("color-scheme", "light");
    root.style.colorScheme = "light";

    return () => {
      if (prevTheme !== null) root.setAttribute("data-theme", prevTheme);
      else root.removeAttribute("data-theme");

      if (prevMode !== null) root.setAttribute("data-spark-mode", prevMode);
      else root.removeAttribute("data-spark-mode");

      if (prevColorSchemeAttr !== null) {
        root.setAttribute("color-scheme", prevColorSchemeAttr);
      } else {
        root.removeAttribute("color-scheme");
      }

      root.style.colorScheme = prevColorSchemeStyle;
    };
  }, []);

  return (
    <div
      data-theme="spark-v2"
      data-spark-mode="light"
      data-testid="public-paper-guard"
      className={className ? `spark-public-paper ${className}` : "spark-public-paper"}
      style={{ colorScheme: "light" }}
    >
      {children}
    </div>
  );
}

export default PublicPaperAppearanceGuard;
