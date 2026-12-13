import type { CSSProperties, ReactNode } from "react";
import { SparkWorkingIndicator } from "@/motion/SparkWorkingIndicator";

/**
 * Layout-shaped loading chrome with progressive status feedback.
 *
 * Fast cached transitions (<280ms) stay quiet so nothing flickers; whenever a
 * rollup, map, or recap query takes a moment, `SparkWorkingIndicator` fades in
 * a 4-bar telemetry pulse + contextual copy ("One second — crunching the
 * numbers…") inside the fixed-height skeleton box (zero CLS).
 */

const Block = ({
  className,
  style,
  children,
}: {
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}) => (
  <div className={`skeleton-block ${className ?? ""}`} style={style}>
    {children}
  </div>
);

/** Fake sidebar + topbar so the app shell never collapses to a black page. */
export function AppShellSkeleton({
  children,
}: {
  children?: ReactNode;
}) {
  return (
    <div
      className="flex min-h-[100dvh] spark-mesh"
      style={{ background: "var(--spark-bg)", color: "var(--spark-text)" }}
      aria-busy="true"
      aria-label="Loading"
    >
      <aside
        className="w-64 shrink-0 hidden md:flex flex-col min-h-[100dvh]"
        style={{
          background: "rgba(var(--spark-bg-rgb),0.85)",
          borderRight: "1px solid var(--spark-border)",
        }}
      >
        <div
          className="px-5 py-5"
          style={{ borderBottom: "1px solid var(--spark-border)" }}
        >
          <Block style={{ height: 28, width: 120 }} />
        </div>
        <div className="flex-1 px-4 py-4 space-y-3">
          <Block style={{ height: 10, width: 72 }} />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Block key={i} style={{ height: 32, width: "100%" }} />
          ))}
          <Block style={{ height: 10, width: 88, marginTop: 16 }} />
          {[0, 1, 2].map((i) => (
            <Block key={`b${i}`} style={{ height: 32, width: "100%" }} />
          ))}
        </div>
      </aside>
      <div className="flex flex-col flex-1 min-w-0">
        <header
          className="h-14 shrink-0 flex items-center justify-between px-6"
          style={{ borderBottom: "1px solid var(--spark-border)" }}
        >
          <Block style={{ height: 12, width: 140 }} />
          <div className="flex items-center gap-3">
            <Block style={{ height: 32, width: 160, borderRadius: 999 }} />
            <Block style={{ height: 32, width: 32, borderRadius: 999 }} />
          </div>
        </header>
        <main className="spark-main-scroll flex-1 overflow-y-auto">
          <div className="p-6 lg:p-10 min-h-full">
            {children ?? <DashboardSkeleton />}
          </div>
        </main>
      </div>
    </div>
  );
}

/**
 * Content-pane fallback for a lazy route inside the signed-in shell.
 * Hidden for the first ~150ms via `.spark-delayed-fallback`, then reveals the
 * page silhouette + route-aware working copy if the route takes a moment.
 */
export function RouteContentSkeleton() {
  return (
    <div
      className="spark-delayed-fallback space-y-6 w-full max-w-[1600px]"
      aria-busy="true"
      aria-label="Loading page"
    >
      <div>
        <Block style={{ height: 32, width: "36%" }} />
        <Block style={{ height: 14, width: "24%", marginTop: 12 }} />
      </div>
      <Block
        className="flex items-center justify-center px-4"
        style={{ height: 56 }}
      >
        <SparkWorkingIndicator usePathname delayMs={180} />
      </Block>
      <div className="space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <Block key={i} style={{ height: 64 }} />
        ))}
      </div>
    </div>
  );
}

/** Compact card shimmer for a dashboard panel, map, or KPI slot. */
export function PanelSkeleton({ label = "Loading" }: { label?: string }) {
  return (
    <div
      className="spark-card p-5 space-y-3"
      aria-busy="true"
      aria-label={label}
    >
      <div className="skeleton-block" style={{ height: 12, width: 160 }} />
      <div
        className="skeleton-block flex items-center justify-center px-4"
        style={{ height: 96 }}
      >
        <SparkWorkingIndicator label={label} />
      </div>
      <div className="skeleton-block" style={{ height: 14, width: "55%" }} />
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-4 w-full" aria-busy="true" aria-label="Loading dashboard">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
        <Block style={{ height: 28, width: 120 }} />
        <Block style={{ height: 32, width: 220, borderRadius: 8 }} />
      </div>
      <div className="spark-card overflow-hidden">
        <div
          className="px-4 py-2.5 flex items-center justify-between gap-3"
          style={{ borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" }}
        >
          <Block style={{ height: 18, width: 180 }} />
          <Block style={{ height: 28, width: 140, borderRadius: 8 }} />
        </div>
        <div
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
          style={{ borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" }}
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className={`p-3.5 sm:p-4 space-y-2 ${i === 4 ? "col-span-2 sm:col-span-1" : ""}`}
            >
              <Block style={{ height: 12, width: "62%" }} />
              <Block style={{ height: 24, width: "48%" }} />
              <Block style={{ height: 14, width: "74%" }} />
            </div>
          ))}
        </div>
        <div className="p-4 lg:p-5">
          <Block
            className="flex items-center justify-center px-4"
            style={{ height: 256 }}
          >
            <SparkWorkingIndicator label="Loading program KPIs" />
          </Block>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] gap-4 items-start">
        <div className="spark-card p-4 sm:p-5 space-y-3">
          <Block style={{ height: 18, width: 160 }} />
          <Block style={{ height: 14, width: "92%" }} />
          <Block style={{ height: 14, width: "84%" }} />
          <Block style={{ height: 14, width: "70%" }} />
        </div>
        <div className="spark-card p-4 sm:p-5 space-y-3">
          <Block style={{ height: 16, width: 140 }} />
          <div className="grid grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <Block key={i} className="w-full aspect-[4/3]" style={{ borderRadius: 8 }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function RecapsListSkeleton() {
  return (
    <div className="space-y-4 w-full max-w-[1600px]" aria-busy="true" aria-label="Loading recaps">
      <div className="spark-card p-3 flex flex-wrap gap-2 items-center">
        <Block style={{ height: 40, width: 100 }} />
        <Block style={{ height: 40, flex: 1, minWidth: 180 }} />
        <Block style={{ height: 40, width: 140 }} />
        <Block style={{ height: 40, width: 160 }} />
      </div>
      <div className="flex justify-center py-1">
        <SparkWorkingIndicator label="Loading recaps" />
      </div>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div
          key={i}
          className="spark-card p-4 flex items-center gap-4"
        >
          <Block style={{ height: 56, width: 56, borderRadius: 10 }} />
          <div className="flex-1 space-y-2">
            <Block style={{ height: 16, width: "40%" }} />
            <Block style={{ height: 12, width: "24%" }} />
          </div>
          <Block style={{ height: 24, width: 72, borderRadius: 999 }} />
        </div>
      ))}
    </div>
  );
}

/**
 * Geometry-matched skeleton for `RecapsListInner` inside `SparkRecapsList`
 * (where the sticky toolbar and 4-tile KPI strip are already rendered above).
 * Matches the 3-column `RecapCard` grid (`h-32` photo banner + title/meta +
 * 3-column metrics footer) or compact row group so workspace switches and cold
 * loads produce zero layout shift.
 */
export function RecapsCardGridSkeleton({
  density = "cards",
}: {
  density?: "cards" | "comfortable" | "compact";
}) {
  if (density === "compact") {
    return (
      <div aria-busy="true" aria-label="Loading recaps">
        <div className="flex justify-center py-1 mb-2">
          <SparkWorkingIndicator label="Loading recaps" />
        </div>
        <div className="spark-inset-group">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="px-4 py-3 flex items-center gap-3"
              style={{
                borderBottom:
                  i < 5 ? "1px solid var(--spark-hairline)" : undefined,
              }}
            >
              <Block style={{ height: 40, width: 40, borderRadius: 8 }} />
              <div className="flex-1 space-y-1.5">
                <Block style={{ height: 14, width: "42%" }} />
                <Block style={{ height: 11, width: "26%" }} />
              </div>
              <Block style={{ height: 22, width: 68, borderRadius: 999 }} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading recaps">
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="spark-card overflow-hidden">
            <Block
              className={i === 1 ? "flex items-center justify-center px-3" : ""}
              style={{ height: 128, borderRadius: 0 }}
            >
              {i === 1 ? <SparkWorkingIndicator label="Loading recaps" /> : null}
            </Block>
            <div className="p-4 space-y-3">
              <div className="space-y-2">
                <Block style={{ height: 16, width: "78%" }} />
                <Block style={{ height: 12, width: "48%" }} />
                <Block style={{ height: 11, width: "56%" }} />
              </div>
              <div
                className="pt-3 grid grid-cols-3 gap-2"
                style={{ borderTop: "1px solid var(--spark-hairline)" }}
              >
                <div className="space-y-1.5">
                  <Block style={{ height: 18, width: 36 }} />
                  <Block style={{ height: 10, width: 56 }} />
                </div>
                <div className="space-y-1.5">
                  <Block style={{ height: 18, width: 28 }} />
                  <Block style={{ height: 10, width: 36 }} />
                </div>
                <div className="space-y-1.5">
                  <Block style={{ height: 18, width: 40 }} />
                  <Block style={{ height: 10, width: 36 }} />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RecapDetailSkeleton() {
  return (
    <div className="max-w-7xl space-y-5" aria-busy="true" aria-label="Loading recap">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div className="space-y-2 flex-1">
          <Block style={{ height: 10, width: 120 }} />
          <Block style={{ height: 32, width: "50%" }} />
          <Block style={{ height: 14, width: "30%" }} />
        </div>
        <Block style={{ height: 40, width: 140, borderRadius: 12 }} />
      </div>
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <Block
            className="flex items-center justify-center px-4"
            style={{ height: 220 }}
          >
            <SparkWorkingIndicator label="Loading recap" />
          </Block>
          <div className="grid grid-cols-3 gap-3">
            <Block style={{ height: 120 }} />
            <Block style={{ height: 120 }} />
            <Block style={{ height: 120 }} />
          </div>
        </div>
        <Block style={{ height: 360 }} />
      </div>
    </div>
  );
}
